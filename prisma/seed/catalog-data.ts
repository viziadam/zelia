import type { AppLocale } from '../../src/i18n/routing';

type L3 = Record<AppLocale, string>;

export type ColorKey = 'negru' | 'maro' | 'bej' | 'gri' | 'albastru' | 'verde' | 'rosu' | 'auriu';
export type MaterialKey =
  'piele-ecologica' | 'textil' | 'poliester' | 'polipropilena' | 'abs' | 'lac';

export const COLORS: Record<ColorKey, { hex: string; names: L3 }> = {
  negru: { hex: '#1E1C1A', names: { ro: 'Negru', hu: 'Fekete', en: 'Black' } },
  maro: { hex: '#7A4B2A', names: { ro: 'Maro', hu: 'Barna', en: 'Brown' } },
  bej: { hex: '#C9B08F', names: { ro: 'Bej', hu: 'Bézs', en: 'Beige' } },
  gri: { hex: '#8A8782', names: { ro: 'Gri', hu: 'Szürke', en: 'Grey' } },
  albastru: { hex: '#3F5F8A', names: { ro: 'Albastru', hu: 'Kék', en: 'Blue' } },
  verde: { hex: '#2F4A3F', names: { ro: 'Verde', hu: 'Zöld', en: 'Green' } },
  rosu: { hex: '#8A2A2A', names: { ro: 'Roșu', hu: 'Piros', en: 'Red' } },
  auriu: { hex: '#C9A24A', names: { ro: 'Auriu', hu: 'Arany', en: 'Gold' } },
};

export const MATERIALS: Record<MaterialKey, L3> = {
  'piele-ecologica': { ro: 'Piele ecologică', hu: 'Textilbőr', en: 'Faux leather' },
  textil: { ro: 'Textil', hu: 'Textil', en: 'Textile' },
  poliester: { ro: 'Poliester', hu: 'Poliészter', en: 'Polyester' },
  polipropilena: { ro: 'Polipropilenă', hu: 'Polipropilén', en: 'Polypropylene' },
  abs: { ro: 'ABS', hu: 'ABS', en: 'ABS' },
  lac: { ro: 'Lac', hu: 'Lakk', en: 'Patent' },
};

export type VariantDef = {
  color: ColorKey;
  size?: 'S' | 'M' | 'L';
  priceBani: number;
  compareAtBani?: number;
  stock: number;
  dims?: [number, number, number]; // height, width, depth (cm)
  weightKg?: number;
  volumeL?: number;
  extraCategories?: string[];
  isNew?: boolean;
};

export type GroupDef = {
  code: string;
  kind: 'bag' | 'suitcase' | 'backpack' | 'cosmetic';
  brand: string;
  category: string;
  names: L3;
  short: L3;
  long: L3;
  material: MaterialKey;
  packaging: { material: string; grams: number }[];
  variants: VariantDef[];
  extra?: { wheels?: string; tsa?: boolean; strapCm?: number; laptopInch?: number };
};

const lorem = (ro: string, hu: string, en: string): L3 => ({ ro, hu, en });

export const GROUPS: GroupDef[] = [
  {
    code: 'LINA',
    kind: 'bag',
    brand: 'Zellia',
    category: 'shoulder-bags',
    names: lorem(
      'Geantă de umăr Lina, piele ecologică',
      'Lina női válltáska, textilbőr',
      'Lina shoulder bag, faux leather',
    ),
    short: lorem(
      'Geantă de umăr elegantă, cu un compartiment principal cu fermoar.',
      'Elegáns válltáska egy fő, cipzáras rekesszel.',
      'Elegant shoulder bag with a zipped main compartment.',
    ),
    long: lorem(
      'Geantă de umăr din piele ecologică, cu compartiment principal cu fermoar, buzunar interior și curea reglabilă. Se potrivește atât la birou, cât și în oraș.',
      'Textilbőr válltáska cipzáras fő rekesszel, belső zsebbel és állítható pánttal. Irodába és városi viseletre egyaránt jó.',
      'Faux leather shoulder bag with a zipped main compartment, inner pocket and adjustable strap. Works for the office and for the city.',
    ),
    material: 'piele-ecologica',
    packaging: [
      { material: 'cardboard', grams: 120 },
      { material: 'plastic', grams: 15 },
    ],
    extra: { strapCm: 120 },
    variants: [
      {
        color: 'negru',
        priceBani: 21999,
        compareAtBani: 25999,
        stock: 24,
        dims: [24, 30, 10],
        weightKg: 0.7,
        volumeL: 7,
      },
      {
        color: 'maro',
        priceBani: 21999,
        compareAtBani: 25999,
        stock: 2,
        dims: [24, 30, 10],
        weightKg: 0.7,
        volumeL: 7,
      },
      {
        color: 'bej',
        priceBani: 21999,
        compareAtBani: 25999,
        stock: 11,
        dims: [24, 30, 10],
        weightKg: 0.7,
        volumeL: 7,
        isNew: true,
      },
    ],
  },
  {
    code: 'MILA',
    kind: 'bag',
    brand: 'Peterson',
    category: 'crossbody-bags',
    names: lorem(
      'Geantă crossbody Mila cu lanț',
      'Mila oldaltáska lánccal',
      'Mila crossbody bag with chain',
    ),
    short: lorem(
      'Geantă crossbody compactă, cu lanț detașabil.',
      'Kompakt oldaltáska levehető lánccal.',
      'Compact crossbody bag with a detachable chain.',
    ),
    long: lorem(
      'Geantă crossbody compactă, cu lanț detașabil și închidere magnetică. Încape telefonul, portofelul și cheile.',
      'Kompakt oldaltáska levehető lánccal és mágneses zárral. Elfér benne a telefon, a pénztárca és a kulcsok.',
      'Compact crossbody bag with a detachable chain and magnetic closure. Fits a phone, wallet and keys.',
    ),
    material: 'piele-ecologica',
    packaging: [{ material: 'cardboard', grams: 90 }],
    extra: { strapCm: 110 },
    variants: [
      {
        color: 'negru',
        priceBani: 16999,
        compareAtBani: 19999,
        stock: 18,
        dims: [16, 22, 8],
        weightKg: 0.4,
        volumeL: 3,
      },
      {
        color: 'bej',
        priceBani: 16999,
        compareAtBani: 19999,
        stock: 9,
        dims: [16, 22, 8],
        weightKg: 0.4,
        volumeL: 3,
      },
    ],
  },
  {
    code: 'ELARA',
    kind: 'bag',
    brand: 'Zellia',
    category: 'handbags',
    names: lorem(
      'Geantă de mână Elara, structurată',
      'Elara női kézitáska, strukturált',
      'Elara structured handbag',
    ),
    short: lorem(
      'Geantă de mână structurată, cu două toarte.',
      'Strukturált kézitáska két füllel.',
      'Structured handbag with two handles.',
    ),
    long: lorem(
      'Geantă de mână structurată, cu două toarte scurte și curea de umăr detașabilă. Interior căptușit, cu trei compartimente.',
      'Strukturált kézitáska két rövid füllel és levehető vállpánttal. Bélelt belső, három rekesszel.',
      'Structured handbag with two short handles and a detachable shoulder strap. Lined interior with three compartments.',
    ),
    material: 'piele-ecologica',
    packaging: [
      { material: 'cardboard', grams: 150 },
      { material: 'plastic', grams: 20 },
    ],
    extra: { strapCm: 125 },
    variants: [
      {
        color: 'maro',
        priceBani: 24999,
        stock: 14,
        dims: [26, 33, 14],
        weightKg: 0.95,
        volumeL: 10,
      },
      {
        color: 'negru',
        priceBani: 24999,
        stock: 0,
        dims: [26, 33, 14],
        weightKg: 0.95,
        volumeL: 10,
      },
    ],
  },
  {
    code: 'URBAN',
    kind: 'backpack',
    brand: 'Zellia',
    category: 'womens-backpacks',
    names: lorem(
      'Rucsac damă Urban, compartiment laptop',
      'Urban női hátizsák laptoprekesszel',
      'Urban women’s backpack with laptop sleeve',
    ),
    short: lorem(
      'Rucsac urban cu compartiment pentru laptop de 14".',
      'Városi hátizsák 14"-os laptoprekesszel.',
      'Urban backpack with a 14" laptop sleeve.',
    ),
    long: lorem(
      'Rucsac urban din poliester impermeabil, cu compartiment căptușit pentru laptop de 14", buzunar frontal și bretele reglabile.',
      'Városi hátizsák vízálló poliészterből, 14"-os bélelt laptoprekesszel, elülső zsebbel és állítható vállpántokkal.',
      'Urban backpack in water-resistant polyester, with a padded 14" laptop sleeve, front pocket and adjustable straps.',
    ),
    material: 'poliester',
    packaging: [
      { material: 'plastic', grams: 35 },
      { material: 'cardboard', grams: 60 },
    ],
    extra: { laptopInch: 14 },
    variants: [
      {
        color: 'negru',
        priceBani: 18999,
        stock: 30,
        dims: [42, 30, 14],
        weightKg: 0.6,
        volumeL: 18,
      },
      { color: 'rosu', priceBani: 18999, stock: 8, dims: [42, 30, 14], weightKg: 0.6, volumeL: 18 },
    ],
  },
  {
    code: 'ASTRA',
    kind: 'bag',
    brand: 'Peterson',
    category: 'laptop-bags',
    names: lorem('Geantă laptop Astra 15,6"', 'Astra laptoptáska 15,6"', 'Astra laptop bag 15.6"'),
    short: lorem(
      'Geantă pentru laptop de până la 15,6".',
      'Laptoptáska 15,6"-ig.',
      'Laptop bag for up to 15.6".',
    ),
    long: lorem(
      'Geantă de laptop din textil rezistent, cu protecție matlasată, buzunare pentru accesorii și curea de umăr detașabilă.',
      'Laptoptáska strapabíró textilből, párnázott védelemmel, tartozékzsebekkel és levehető vállpánttal.',
      'Laptop bag in durable textile with padded protection, accessory pockets and a detachable shoulder strap.',
    ),
    material: 'textil',
    packaging: [{ material: 'cardboard', grams: 110 }],
    extra: { laptopInch: 15.6 },
    variants: [
      { color: 'gri', priceBani: 27999, stock: 6, dims: [30, 40, 8], weightKg: 0.8, volumeL: 9 },
    ],
  },
  {
    code: 'NOVA',
    kind: 'bag',
    brand: 'Zellia',
    category: 'evening-bags',
    names: lorem(
      'Geantă de ocazie Nova, finisaj lucios',
      'Nova alkalmi táska, fényes felület',
      'Nova evening bag, glossy finish',
    ),
    short: lorem(
      'Clutch de seară cu lănțișor auriu.',
      'Estélyi clutch arany lánccal.',
      'Evening clutch with a golden chain.',
    ),
    long: lorem(
      'Clutch de seară cu finisaj lucios și lănțișor auriu detașabil. Încape telefonul și accesoriile esențiale.',
      'Estélyi clutch fényes felülettel és levehető arany lánccal. Elfér benne a telefon és a legfontosabb kellékek.',
      'Evening clutch with a glossy finish and a detachable golden chain. Fits a phone and the essentials.',
    ),
    material: 'lac',
    packaging: [{ material: 'cardboard', grams: 70 }],
    variants: [
      {
        color: 'auriu',
        priceBani: 12999,
        compareAtBani: 14999,
        stock: 12,
        dims: [12, 22, 5],
        weightKg: 0.25,
        volumeL: 1.5,
      },
    ],
  },
  {
    code: 'PPB088',
    kind: 'suitcase',
    brand: 'Zellia',
    category: 'suitcases',
    names: lorem('Troler polipropilenă', 'Polipropilén bőrönd', 'Polypropylene suitcase'),
    short: lorem(
      'Troler rigid din polipropilenă, ușor și rezistent.',
      'Könnyű és ellenálló kemény bőrönd polipropilénből.',
      'Light and durable hard-shell polypropylene suitcase.',
    ),
    long: lorem(
      'Troler rigid din polipropilenă, cu 4 roți duble rotative la 360°, lacăt TSA, mâner telescopic reglabil și interior căptușit cu curele de fixare.',
      'Kemény polipropilén bőrönd 4 db 360°-ban forgó dupla kerékkel, TSA-zárral, állítható teleszkópos fogantyúval és rögzítőpántos bélelt belsővel.',
      'Hard-shell polypropylene suitcase with 4 double spinner wheels, TSA lock, adjustable telescopic handle and a lined interior with straps.',
    ),
    material: 'polipropilena',
    packaging: [
      { material: 'cardboard', grams: 420 },
      { material: 'plastic', grams: 35 },
    ],
    extra: { wheels: '4', tsa: true },
    variants: [
      {
        color: 'albastru',
        size: 'S',
        priceBani: 34999,
        compareAtBani: 39999,
        stock: 14,
        dims: [55, 40, 20],
        weightKg: 2.45,
        volumeL: 35,
        extraCategories: ['cabin-luggage'],
      },
      {
        color: 'albastru',
        size: 'M',
        priceBani: 44999,
        stock: 10,
        dims: [65, 44, 26],
        weightKg: 3.2,
        volumeL: 65,
        extraCategories: ['medium-size'],
      },
      {
        color: 'albastru',
        size: 'L',
        priceBani: 54999,
        stock: 5,
        dims: [75, 50, 30],
        weightKg: 4.1,
        volumeL: 95,
        extraCategories: ['large-size'],
      },
      {
        color: 'negru',
        size: 'S',
        priceBani: 34999,
        compareAtBani: 39999,
        stock: 22,
        dims: [55, 40, 20],
        weightKg: 2.45,
        volumeL: 35,
        extraCategories: ['cabin-luggage'],
      },
      {
        color: 'negru',
        size: 'M',
        priceBani: 44999,
        stock: 2,
        dims: [65, 44, 26],
        weightKg: 3.2,
        volumeL: 65,
        extraCategories: ['medium-size'],
      },
      {
        color: 'negru',
        size: 'L',
        priceBani: 54999,
        stock: 7,
        dims: [75, 50, 30],
        weightKg: 4.1,
        volumeL: 95,
        extraCategories: ['large-size'],
      },
    ],
  },
  {
    code: 'SETABS3',
    kind: 'suitcase',
    brand: 'Zellia',
    category: 'luggage-sets',
    names: lorem(
      'Set 3 trolere ABS, roți 360°',
      '3 részes ABS bőröndszett, 360°-os kerekek',
      '3-piece ABS luggage set, 360° wheels',
    ),
    short: lorem(
      'Set de 3 trolere (cabină, mediu, mare) din ABS.',
      '3 db-os bőröndszett (kabin, közepes, nagy) ABS-ből.',
      'Set of 3 suitcases (cabin, medium, large) in ABS.',
    ),
    long: lorem(
      'Set de 3 trolere din ABS lucios: cabină, mediu și mare. Roți duble rotative la 360°, lacăt TSA și mâner telescopic.',
      '3 db-os, fényes ABS bőröndszett: kabin, közepes és nagy méret. 360°-ban forgó dupla kerekek, TSA-zár és teleszkópos fogantyú.',
      'Set of 3 glossy ABS suitcases: cabin, medium and large. Double spinner wheels, TSA lock and telescopic handle.',
    ),
    material: 'abs',
    packaging: [
      { material: 'cardboard', grams: 1100 },
      { material: 'plastic', grams: 90 },
    ],
    extra: { wheels: '4', tsa: true },
    variants: [
      {
        color: 'negru',
        priceBani: 89999,
        compareAtBani: 109999,
        stock: 8,
        weightKg: 9.8,
        volumeL: 190,
        extraCategories: ['suitcases'],
      },
    ],
  },
  {
    code: 'AERO40',
    kind: 'backpack',
    brand: 'Peterson',
    category: 'backpacks',
    names: lorem(
      'Rucsac Aero 40 l, impermeabil',
      'Aero hátizsák 40 l, vízálló',
      'Aero backpack 40 l, water-resistant',
    ),
    short: lorem(
      'Rucsac de călătorie de 40 l, impermeabil.',
      '40 literes, vízálló utazóhátizsák.',
      '40 l water-resistant travel backpack.',
    ),
    long: lorem(
      'Rucsac de călătorie de 40 l, din poliester impermeabil, cu compartiment pentru laptop, spate ventilat și bretele ergonomice.',
      '40 literes utazóhátizsák vízálló poliészterből, laptoprekesszel, szellőző háttal és ergonomikus vállpántokkal.',
      '40 l travel backpack in water-resistant polyester with a laptop compartment, ventilated back and ergonomic straps.',
    ),
    material: 'poliester',
    packaging: [{ material: 'plastic', grams: 40 }],
    extra: { laptopInch: 15.6 },
    variants: [
      {
        color: 'negru',
        priceBani: 15999,
        stock: 19,
        dims: [55, 35, 22],
        weightKg: 0.95,
        volumeL: 40,
        extraCategories: ['sports-bags'],
      },
      {
        color: 'verde',
        priceBani: 15999,
        stock: 13,
        dims: [55, 35, 22],
        weightKg: 0.95,
        volumeL: 40,
      },
    ],
  },
  {
    code: 'COSM1',
    kind: 'cosmetic',
    brand: 'Zellia',
    category: 'toiletry-bags',
    names: lorem('Geantă cosmetică de călătorie', 'Utazó kozmetikai táska', 'Travel toiletry bag'),
    short: lorem(
      'Geantă cosmetică cu fermoar și buzunar transparent.',
      'Kozmetikai táska cipzárral és átlátszó zsebbel.',
      'Toiletry bag with a zip and a transparent pocket.',
    ),
    long: lorem(
      'Geantă cosmetică din poliester, cu căptușeală impermeabilă, fermoar dublu și buzunar transparent pentru lichide.',
      'Kozmetikai táska poliészterből, vízálló béléssel, dupla cipzárral és átlátszó folyadékzsebbel.',
      'Polyester toiletry bag with a waterproof lining, double zip and a transparent liquids pocket.',
    ),
    material: 'poliester',
    packaging: [{ material: 'plastic', grams: 12 }],
    variants: [
      { color: 'negru', priceBani: 7999, stock: 40, dims: [14, 24, 10], weightKg: 0.2, volumeL: 3 },
      { color: 'bej', priceBani: 7999, stock: 3, dims: [14, 24, 10], weightKg: 0.2, volumeL: 3 },
    ],
  },
  {
    code: 'WKND45',
    kind: 'bag',
    brand: 'Peterson',
    category: 'sports-bags',
    names: lorem('Geantă sport weekend 45 l', 'Weekend sporttáska 45 l', 'Weekend sports bag 45 l'),
    short: lorem(
      'Geantă sport de 45 l, cu compartiment pentru pantofi.',
      '45 literes sporttáska cipőrekesszel.',
      '45 l sports bag with a shoe compartment.',
    ),
    long: lorem(
      'Geantă sport de 45 l, din poliester rezistent, cu compartiment separat pentru pantofi și curea de umăr matlasată.',
      '45 literes sporttáska strapabíró poliészterből, külön cipőrekesszel és párnázott vállpánttal.',
      '45 l sports bag in durable polyester with a separate shoe compartment and a padded shoulder strap.',
    ),
    material: 'poliester',
    packaging: [{ material: 'plastic', grams: 45 }],
    extra: { strapCm: 140 },
    variants: [
      {
        color: 'negru',
        priceBani: 15999,
        stock: 16,
        dims: [30, 55, 28],
        weightKg: 0.9,
        volumeL: 45,
      },
      {
        color: 'albastru',
        priceBani: 15999,
        stock: 4,
        dims: [30, 55, 28],
        weightKg: 0.9,
        volumeL: 45,
      },
    ],
  },
];

export const ATTRIBUTES = [
  {
    key: 'color',
    type: 'COLOR',
    unit: null,
    filterable: true,
    variantAxis: true,
    productField: null,
    names: { ro: 'Culoare', hu: 'Szín', en: 'Color' },
  },
  {
    key: 'size',
    type: 'SELECT',
    unit: null,
    filterable: false,
    variantAxis: true,
    productField: null,
    names: { ro: 'Mărime', hu: 'Méret', en: 'Size' },
  },
  {
    key: 'material',
    type: 'SELECT',
    unit: null,
    filterable: true,
    variantAxis: false,
    productField: null,
    names: { ro: 'Material', hu: 'Anyag', en: 'Material' },
  },
  {
    key: 'dimensions',
    type: 'TEXT',
    unit: 'cm',
    filterable: false,
    variantAxis: false,
    productField: 'dimensions',
    names: {
      ro: 'Dimensiuni (Î × L × A)',
      hu: 'Méretek (M × Sz × Mé)',
      en: 'Dimensions (H × W × D)',
    },
  },
  {
    key: 'weight',
    type: 'NUMBER',
    unit: 'kg',
    filterable: false,
    variantAxis: false,
    productField: 'weightKg',
    names: { ro: 'Greutate', hu: 'Súly', en: 'Weight' },
  },
  {
    key: 'volume',
    type: 'NUMBER',
    unit: 'l',
    filterable: true,
    variantAxis: false,
    productField: 'volumeL',
    names: { ro: 'Volum', hu: 'Űrtartalom', en: 'Volume' },
  },
  {
    key: 'wheels',
    type: 'TEXT',
    unit: null,
    filterable: false,
    variantAxis: false,
    productField: null,
    names: { ro: 'Tip roți', hu: 'Kerekek típusa', en: 'Wheel type' },
  },
  {
    key: 'tsa-lock',
    type: 'SELECT',
    unit: null,
    filterable: false,
    variantAxis: false,
    productField: null,
    names: { ro: 'Lacăt TSA', hu: 'TSA-zár', en: 'TSA lock' },
  },
  {
    key: 'strap-length',
    type: 'NUMBER',
    unit: 'cm',
    filterable: false,
    variantAxis: false,
    productField: null,
    names: { ro: 'Lungime curea', hu: 'Pánt hossza', en: 'Strap length' },
  },
  {
    key: 'laptop-compartment',
    type: 'NUMBER',
    unit: 'inch',
    filterable: false,
    variantAxis: false,
    productField: null,
    names: { ro: 'Compartiment laptop', hu: 'Laptoprekesz', en: 'Laptop compartment' },
  },
] as const;

/** Which attributes each category uses (and so which filters it offers). Children inherit from their parent in the UI. */
export const CATEGORY_ATTRIBUTES: Record<string, string[]> = {
  bags: ['color', 'material', 'strap-length'],
  'laptop-bags': ['color', 'material', 'laptop-compartment'],
  'womens-backpacks': ['color', 'material', 'volume', 'laptop-compartment'],
  travel: ['color', 'material', 'volume'],
  suitcases: ['color', 'size', 'material', 'dimensions', 'weight', 'volume', 'wheels', 'tsa-lock'],
  backpacks: ['color', 'material', 'volume', 'laptop-compartment'],
  'sports-bags': ['color', 'material', 'volume'],
};

export const EXCHANGE_HUF_PER_RON = 84; // used only for plausible seed supplier prices
