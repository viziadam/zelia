import type { PrismaClient } from '../../src/generated/prisma/client';

type L3 = { ro: string; hu: string; en: string };
const LOCALES = ['ro', 'hu', 'en'] as const;
const DAY = 86_400_000;

const l3 = (ro: string, hu: string, en: string): L3 => ({ ro, hu, en });

/** Demo homepage (SPEC 4.2): blocks in order, editable in the admin from S2.4. Texts are placeholders. */
export async function seedHomepage(prisma: PrismaClient, now: Date): Promise<void> {
  const block = async (
    type: string,
    position: number,
    content: Record<string, L3 | Record<string, L3>[]>,
    config: Record<string, unknown> = {},
  ) => {
    const created = await prisma.homepageBlock.create({
      data: { type, position, config: config as object },
    });
    await prisma.homepageBlockTranslation.createMany({
      data: LOCALES.map((locale) => ({
        blockId: created.id,
        locale,
        content: Object.fromEntries(
          Object.entries(content).map(([k, v]) => [
            k,
            Array.isArray(v) ? v.map((it) => pickLocale(it, locale)) : v[locale],
          ]),
        ),
      })),
    });
    return created;
  };

  const hero = await block(
    'hero',
    1,
    { secondaryCta: l3('Trolere de cabină', 'Kabinbőröndök', 'Cabin suitcases') },
    { secondaryLinkTo: 'category:suitcases' },
  );
  const slides: {
    linkTo: string;
    image: string;
    eyebrow: L3;
    title: L3;
    text: L3;
    cta: L3;
  }[] = [
    {
      linkTo: 'category:bags',
      image: '/placeholders/bag-1.svg',
      eyebrow: l3('Colecția toamnă–iarnă', 'Ősz–téli kollekció', 'Autumn–winter collection'),
      title: l3(
        'Genți create pentru fiecare zi și fiecare drum',
        'Táskák minden napra és minden útra',
        'Bags made for every day and every journey',
      ),
      text: l3(
        'Modele noi de genți și trolere, livrate în 2–4 zile lucrătoare, cu plata la livrare.',
        'Új táskák és bőröndök, 2–4 munkanapos szállítással, utánvéttel.',
        'New bags and suitcases, delivered in 2–4 working days, with cash on delivery.',
      ),
      cta: l3('Descoperă genți', 'Fedezd fel a táskákat', 'Discover bags'),
    },
    {
      linkTo: 'category:suitcases',
      image: '/placeholders/suitcase-1.svg',
      eyebrow: l3('Pregătit de drum', 'Útra készen', 'Ready to travel'),
      title: l3(
        'Trolere ușoare, rezistente, potrivite pentru cabină',
        'Könnyű, strapabíró, kabinméretű bőröndök',
        'Light, durable, cabin-size suitcases',
      ),
      text: l3(
        'Verifică dimensiunile admise de companiile aeriene și alege trolerul potrivit.',
        'Ellenőrizd a légitársaságok méretkorlátait, és válaszd ki a megfelelő bőröndöt.',
        "Check the airlines' size limits and pick the right suitcase.",
      ),
      cta: l3('Vezi trolerele', 'Nézd meg a bőröndöket', 'See suitcases'),
    },
  ];
  for (const [i, s] of slides.entries()) {
    const banner = await prisma.banner.create({
      data: { blockId: hero.id, imageUrl: s.image, linkTo: s.linkTo, position: i },
    });
    await prisma.bannerTranslation.createMany({
      data: LOCALES.map((locale) => ({
        bannerId: banner.id,
        locale,
        eyebrow: s.eyebrow[locale],
        title: s.title[locale],
        text: s.text[locale],
        ctaLabel: s.cta[locale],
        imageAlt: s.title[locale],
      })),
    });
  }

  await block(
    'category_tiles',
    2,
    {},
    { categoryKeys: ['shoulder-bags', 'suitcases', 'backpacks', 'toiletry-bags'] },
  );
  await block(
    'new_products',
    3,
    {
      title: l3('Noutăți', 'Újdonságok', 'New arrivals'),
      viewAll: l3('Vezi toate', 'Összes megtekintése', 'View all'),
    },
    { count: 4, linkTo: 'category:bags' },
  );
  await block(
    'travel_guide',
    4,
    {
      eyebrow: l3('Călătorie', 'Utazás', 'Travel'),
      title: l3(
        'Ce încape în bagajul de cabină?',
        'Mi fér el a kabinbőröndben?',
        'What fits in cabin luggage?',
      ),
      text: l3(
        'Verifică dimensiunile admise de companiile aeriene înainte de zbor.',
        'Repülés előtt ellenőrizd a légitársaságok engedélyezett méreteit.',
        "Check the airlines' allowed sizes before you fly.",
      ),
      cta: l3('Vezi trolerele de cabină', 'Kabinbőröndök megtekintése', 'See cabin suitcases'),
    },
    { linkTo: 'category:suitcases', airlines: 4 },
  );
  await block(
    'promotions',
    5,
    {
      title: l3('Promoții', 'Akciók', 'Sale'),
      viewAll: l3('Vezi toate', 'Összes megtekintése', 'View all'),
    },
    {
      count: 4,
      linkTo: 'route:/promotions',
      countdownEndsAt: new Date(now.getTime() + 14 * DAY).toISOString(),
    },
  );
  await block('usp', 6, {
    items: [
      {
        icon: l3('truck', 'truck', 'truck'),
        title: l3('Livrare în 2–4 zile', 'Szállítás 2–4 nap alatt', 'Delivery in 2–4 days'),
        text: l3('În toată România', 'Egész Romániában', 'Across Romania'),
      },
      {
        icon: l3('return', 'return', 'return'),
        title: l3('Retur în 14 zile', '14 napos visszaküldés', '14-day returns'),
        text: l3('Fără explicații', 'Indoklás nélkül', 'No questions asked'),
      },
      {
        icon: l3('wallet', 'wallet', 'wallet'),
        title: l3('Plată la livrare', 'Utánvét', 'Cash on delivery'),
        text: l3('Sau cu cardul', 'Vagy bankkártyával', 'Or pay by card'),
      },
      {
        icon: l3('shield', 'shield', 'shield'),
        title: l3('Garanție', 'Garancia', 'Warranty'),
        text: l3('Conform legii', 'A jogszabályok szerint', 'As required by law'),
      },
    ],
  });
  await block('newsletter', 7, {
    title: l3('Rămâi la curent', 'Maradj naprakész', 'Stay in the loop'),
    text: l3(
      'Oferte și noutăți, direct în e-mail.',
      'Ajánlatok és újdonságok közvetlenül e-mailben.',
      'Offers and news straight to your inbox.',
    ),
  });
}

function pickLocale(item: Record<string, L3>, locale: 'ro' | 'hu' | 'en') {
  return Object.fromEntries(Object.entries(item).map(([k, v]) => [k, v[locale]]));
}
