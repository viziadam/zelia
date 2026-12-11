import type { ReactNode } from 'react';
import { Heart } from 'lucide-react';
import {
  CabinCheck,
  CountdownChips,
  FreeShippingBar,
  StockStatus,
} from '@/components/shop/commerce-bits';
import { ProductCard } from '@/components/shop/product-card';
import { QuantityStepper } from '@/components/shop/quantity-stepper';
import {
  Accordion,
  Badge,
  Button,
  Card,
  Checkbox,
  Chip,
  Input,
  Price,
  ProductCardSkeleton,
  Select,
  Sheet,
} from '@/components/ui';
import { ToastDemo } from './toast-demo';

export const metadata = { title: 'UI catalog (dev)', robots: { index: false } };

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-eyebrow text-text-muted">{title}</h2>
      {children}
    </section>
  );
}

// Demonstration copy is Romanian (design-terv p6); real UI copy always comes from messages/*.json.
export default function UiCatalog() {
  return (
    <main className="container-shop flex flex-col gap-12 py-12">
      <header>
        <p className="text-eyebrow text-text-muted">dev only</p>
        <h1>Komponensek</h1>
      </header>

      <div className="grid gap-12 md:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-8">
          <Group title="Gombok">
            <div className="flex flex-wrap gap-3">
              <Button>Adaugă în coș</Button>
              <Button variant="secondary">Vezi detalii</Button>
              <Button variant="accent">Vezi promoțiile</Button>
              <Button size="sm">Aplică</Button>
              <Button variant="ghost" className="underline">
                Șterge filtrele
              </Button>
              <Button>Fókusz állapot</Button>
              <Button disabled>Inaktív</Button>
              <Button loading>Se încarcă</Button>
            </div>
          </Group>
          <Group title="Jelvények">
            <div className="flex flex-wrap gap-2">
              <Badge variant="sale">−12%</Badge>
              <Badge variant="new">Nou</Badge>
              <Badge variant="low-stock">Stoc limitat</Badge>
              <Badge variant="info">Bagaj de cabină</Badge>
            </div>
          </Group>
          <Group title="Chipek">
            <div className="flex flex-wrap gap-2">
              <Chip active>Toate</Chip>
              <Chip>Genți de umăr</Chip>
              <Chip>Crossbody</Chip>
              <Chip removeLabel="Elimină filtrul: Negru">Negru</Chip>
            </div>
          </Group>
        </div>

        <div className="flex flex-col gap-6">
          <Group title="Űrlapelemek">
            <Input label="E-mail" type="email" placeholder="nume@exemplu.ro" />
            <Select label="Județ" defaultValue="CJ">
              <option value="CJ">Cluj</option>
              <option value="B">București</option>
            </Select>
            <Input label="Cod poștal" defaultValue="40012" error="Codul poștal are 6 cifre." />
            <Checkbox defaultChecked label="Accept termenii și condițiile" />
            <Checkbox label="Vreau să primesc newsletter" />
          </Group>
          <Group title="Mennyiség">
            <QuantityStepper
              label="Cantitate"
              decreaseLabel="Scade cantitatea"
              increaseLabel="Crește cantitatea"
            />
          </Group>
        </div>

        <div className="flex flex-col gap-6">
          <Group title="Készlet és kézbesítés">
            <StockStatus level="in" label="În stoc" detail="livrare estimată joi, 4 dec." />
            <StockStatus level="low" label="Stoc limitat" detail="ultimele 2 bucăți" />
            <StockStatus level="out" label="Stoc epuizat" detail="anunță-mă" />
          </Group>
          <Group title="Akciós visszaszámláló">
            <CountdownChips caption="Ofertă valabilă încă" parts={['02 z', '14 h', '36 m']} />
          </Group>
          <Group title="Kabin-ellenőrző">
            <CabinCheck
              title="Se încadrează ca bagaj de cabină?"
              rows={[
                { airline: 'Compania aeriană A · cabină', fits: true, yes: 'Da', no: 'Nu' },
                { airline: 'Compania aeriană B · bagaj mic', fits: false, yes: 'Da', no: 'Nu' },
              ]}
              footnote="Dimensiunile companiilor se setează din admin."
            />
          </Group>
          <Group title="Ár">
            <div className="flex flex-col gap-2">
              <Price amount={34999} locale="ro" size="pdp" />
              <Price amount={21999} compareAt={25999} locale="ro" />
              <Price amount={124999} locale="hu" />
              <Price amount={124999} locale="en" />
            </div>
          </Group>
        </div>

        <div className="flex flex-col gap-6">
          <Group title="Termékkártya">
            <div className="grid grid-cols-2 gap-3">
              <ProductCard
                locale="ro"
                wishlistLabel="Adaugă la favorite"
                product={{
                  id: '1',
                  href: '#',
                  name: 'Geantă de umăr Lina, piele ecologică',
                  brand: 'Zellia',
                  priceBani: 21999,
                  compareAtBani: 25999,
                  badges: [{ variant: 'sale', label: '−15%' }],
                  swatches: [
                    { color: 'black', name: 'Negru' },
                    { color: 'saddlebrown', name: 'Maro' },
                    { color: 'tan', name: 'Bej' },
                  ],
                }}
              />
              <ProductCard
                locale="ro"
                wishlistLabel="Adaugă la favorite"
                product={{
                  id: '2',
                  href: '#',
                  name: 'Geantă cosmetică de călătorie',
                  brand: 'Zellia',
                  priceBani: 7999,
                  placeholder: 'cosmetic',
                  badges: [{ variant: 'low-stock', label: 'Stoc limitat' }],
                }}
              />
            </div>
          </Group>
          <Group title="Ingyenes szállítás sáv">
            <FreeShippingBar
              message={
                <>
                  Mai adaugă <strong>50,01 lei</strong> pentru livrare gratuită
                </>
              }
              progress={0.8}
            />
          </Group>
        </div>
      </div>

      <div className="grid gap-12 md:grid-cols-2">
        <Group title="Accordion">
          <Accordion
            defaultOpen={['spec']}
            items={[
              {
                id: 'desc',
                title: 'Descriere',
                content:
                  'Geantă de umăr din piele ecologică, cu compartiment principal cu fermoar.',
              },
              {
                id: 'spec',
                title: 'Specificații',
                content: 'Dimensiuni 55 × 40 × 20 cm · Greutate 2,45 kg · Volum 35 l',
              },
              { id: 'gpsr', title: 'Siguranța produsului', content: '[JOGÁSZ TÖLTI KI]' },
            ]}
          />
        </Group>
        <Group title="Sheet, toast, skeleton, card">
          <div className="flex flex-wrap items-center gap-3">
            <Sheet
              title="Filtre"
              closeLabel="Închide"
              trigger={<Button variant="secondary">Filtre (2)</Button>}
            >
              <p className="text-body-sm">Conținutul filtrelor apare aici.</p>
            </Sheet>
            <ToastDemo />
          </div>
          <Card className="p-6">
            <p className="text-h4">Coșul tău este gol</p>
            <p className="text-body-sm text-text-muted">Descoperă genți și trolere noi.</p>
            <Button className="mt-3">
              <Heart aria-hidden strokeWidth={1.5} className="size-4" />
              Continuă cumpărăturile
            </Button>
          </Card>
          <div className="grid max-w-md grid-cols-2 gap-3">
            <ProductCardSkeleton />
            <ProductCardSkeleton />
          </div>
        </Group>
      </div>
    </main>
  );
}
