import { describe, expect, it } from 'vitest';
import { parseBnrXml } from './bnr';

const XML = `<?xml version="1.0" encoding="utf-8"?>
<DataSet xmlns="http://www.bnr.ro/xsd" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <Header><Publisher>National Bank of Romania</Publisher><PublishingDate>2026-12-11</PublishingDate><MessageType>DR</MessageType></Header>
  <Body>
    <Subject>Reference rates</Subject>
    <OrigCurrency>RON</OrigCurrency>
    <Cube date="2026-12-11">
      <Rate currency="EUR">5.0950</Rate>
      <Rate currency="HUF" multiplier="100">1.2790</Rate>
      <Rate currency="USD">4.3511</Rate>
    </Cube>
  </Body>
</DataSet>`;

describe('parseBnrXml', () => {
  it('reads the date and the RON price of one unit, applying the multiplier', () => {
    const r = parseBnrXml(XML);
    expect(r?.date).toBe('2026-12-11');
    expect(r?.eurRon).toBeCloseTo(5.095, 6);
    expect(r?.hufRon).toBeCloseTo(0.01279, 8);
  });
  it('derives EUR → HUF from the two rates', () => {
    const r = parseBnrXml(XML)!;
    expect(r.eurHuf).toBeCloseTo(5.095 / 0.01279, 4);
  });
  it('returns null for anything that is not a usable BNR document', () => {
    expect(parseBnrXml('')).toBeNull();
    expect(parseBnrXml('<html>Service unavailable</html>')).toBeNull();
    expect(
      parseBnrXml(
        XML.replace('Rate currency="HUF" multiplier="100">1.2790', 'Rate currency="HUF">abc'),
      ),
    ).toBeNull();
    expect(parseBnrXml(XML.replace(/<Rate currency="EUR">[^<]*<\/Rate>/, ''))).toBeNull();
    expect(parseBnrXml(XML.replace('2026-12-11"', 'yesterday"'))).toBeNull();
  });
  it('rejects absurd values instead of storing them', () => {
    expect(parseBnrXml(XML.replace('5.0950', '0'))).toBeNull();
    expect(parseBnrXml(XML.replace('5.0950', '5000'))).toBeNull();
  });
});
