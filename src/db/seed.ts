import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import { cafeTables, menuCategories, products, settings } from './schema.ts';

let seedPromise: Promise<void> | null = null;
let seeded = false;

export const KIAAN_MENU_CATALOG: Array<{
  category: string;
  sortOrder: number;
  items: Array<{ name: string; price: string; description: string }>;
}> = [
  {
    category: 'House Special',
    sortOrder: 1,
    items: [
      { name: 'Tokyo Sunset', price: '300.00', description: 'House Special' },
      { name: 'Lit Up', price: '280.00', description: 'House Special' },
      { name: 'Mont Blanc', price: '280.00', description: 'House Special' },
      { name: 'Spanner Matcha', price: '300.00', description: 'House Special' },
      { name: 'Classic Barrel', price: '270.00', description: 'House Special' },
      { name: 'Barrel Tonic', price: '300.00', description: 'House Special' },
    ],
  },
  {
    category: 'Hot / Iced Coffee',
    sortOrder: 2,
    items: [
      { name: 'Espresso (Iced / Hot)', price: '130.00', description: 'Hot / Iced Coffee' },
      { name: 'Americano (Iced / Hot)', price: '160.00', description: 'Hot / Iced Coffee' },
      { name: 'Latte (Iced / Hot)', price: '180.00', description: 'Hot / Iced Coffee' },
      { name: 'Mocha (Iced / Hot)', price: '200.00', description: 'Hot / Iced Coffee' },
      { name: 'Cappuccino', price: '180.00', description: 'Hot / Iced Coffee' },
      { name: 'Long Black', price: '180.00', description: 'Hot / Iced Coffee' },
      { name: 'Flat White', price: '180.00', description: 'Hot / Iced Coffee' },
      { name: 'Bon-Bon', price: '180.00', description: 'Hot / Iced Coffee' },
      { name: 'Affogato', price: '220.00', description: 'Hot / Iced Coffee' },
      { name: 'Vietnamese', price: '220.00', description: 'Hot / Iced Coffee' },
      { name: 'Pour Over', price: '230.00', description: 'Hot / Iced Coffee' },
    ],
  },
  {
    category: 'Tonic Base Coffee',
    sortOrder: 3,
    items: [
      { name: 'Tonic / Ginger Espresso', price: '240.00', description: 'Tonic Base Coffee' },
      { name: 'Cranberry Cold Brew', price: '280.00', description: 'Tonic Base Coffee' },
      { name: 'Orange Espresso', price: '280.00', description: 'Tonic Base Coffee' },
      { name: 'Mazagran', price: '280.00', description: 'Tonic Base Coffee' },
      { name: 'Tonic / Ginger Cold Brew', price: '240.00', description: 'Tonic Base Coffee' },
    ],
  },
  {
    category: 'Matcha Base',
    sortOrder: 4,
    items: [
      { name: 'Matcha Latte', price: '220.00', description: 'Matcha Base' },
      { name: 'Matcha Tonic', price: '240.00', description: 'Matcha Base' },
      { name: 'Orange Matcha', price: '270.00', description: 'Matcha Base' },
      { name: 'Strawberry / Blueberry Matcha', price: '270.00', description: 'Matcha Base' },
    ],
  },
  {
    category: 'Frappe Base',
    sortOrder: 5,
    items: [
      { name: 'Classic Frappe', price: '230.00', description: 'Frappe Base' },
      { name: 'Oreo · KitKat Frappe', price: '320.00', description: 'Frappe Base' },
      { name: 'Blueberry Blast', price: '320.00', description: 'Frappe Base' },
    ],
  },
  {
    category: 'Iced Tea',
    sortOrder: 6,
    items: [
      { name: 'Peach Iced Tea', price: '200.00', description: 'Iced Tea' },
      { name: 'Lemon Iced Tea', price: '200.00', description: 'Iced Tea' },
      { name: 'Special Iced Tea', price: '230.00', description: 'Iced Tea' },
    ],
  },
  {
    category: 'Non-Coffee',
    sortOrder: 7,
    items: [
      { name: 'Cloud Coffee (Milk Base)', price: '280.00', description: 'Non-Coffee' },
      { name: 'Coconut Cloud', price: '280.00', description: 'Non-Coffee' },
      { name: 'Electric Drop', price: '280.00', description: 'Non-Coffee' },
      { name: 'Sangria', price: '200.00', description: 'Non-Coffee' },
    ],
  },
  {
    category: 'Hot Chocolate',
    sortOrder: 8,
    items: [
      { name: 'Hot Chocolate (Hazelnut / Caramel)', price: '200.00', description: 'Hot Chocolate' },
      { name: 'Cinnamon Chocolate', price: '280.00', description: 'Hot Chocolate' },
      { name: 'OZ Chocolate', price: '200.00', description: 'Hot Chocolate' },
    ],
  },
  {
    category: 'Coffee Add-Ons',
    sortOrder: 9,
    items: [
      { name: 'Cream (Blueberry / Strawberry)', price: '40.00', description: 'Coffee Add-On' },
      { name: 'Tonic Base Add-On (Coffee)', price: '30.00', description: 'Coffee Add-On' },
      { name: 'Nutella / Biscoff (Coffee)', price: '40.00', description: 'Coffee Add-On' },
    ],
  },
  {
    category: 'Pizza',
    sortOrder: 10,
    items: [
      { name: 'Cheesy Margherita', price: '550.00', description: 'Pizza' },
      { name: 'Farm Fresh', price: '650.00', description: 'Pizza' },
      { name: 'Creamy Mushroom', price: '600.00', description: 'Pizza' },
      { name: 'Pesto Paneer', price: '600.00', description: 'Pizza' },
    ],
  },
  {
    category: 'Ramyun',
    sortOrder: 11,
    items: [
      { name: 'Kimchi Ramyun', price: '260.00', description: 'Ramyun' },
      { name: 'Red Hot Ramyun', price: '260.00', description: 'Ramyun' },
      { name: 'Fiery Hot Ramyun', price: '260.00', description: 'Ramyun' },
      { name: 'Coconut Curry Ramyun', price: '290.00', description: 'Ramyun' },
    ],
  },
  {
    category: 'Nachos',
    sortOrder: 12,
    items: [
      { name: 'Nachos with Dip', price: '210.00', description: 'Nachos' },
      { name: 'Mexican Nachos', price: '240.00', description: 'Nachos' },
      { name: 'Cheese Loaded Nachos', price: '300.00', description: 'Nachos' },
    ],
  },
  {
    category: 'Fries',
    sortOrder: 13,
    items: [
      { name: 'Salted Fries', price: '220.00', description: 'Fries' },
      { name: 'Peri Peri Fries', price: '240.00', description: 'Fries' },
      { name: 'Cheese Loaded Fries', price: '290.00', description: 'Fries' },
      { name: 'Butter Cheese Fries', price: '280.00', description: 'Fries' },
      { name: 'Jalapeno Fries', price: '300.00', description: 'Fries' },
    ],
  },
  {
    category: 'Toast',
    sortOrder: 14,
    items: [
      { name: 'Paneer Loaf', price: '310.00', description: 'Toast' },
      { name: 'Mexican Loaf', price: '310.00', description: 'Toast' },
      { name: 'Mushroom Toast', price: '270.00', description: 'Toast' },
      { name: 'Cheese Chilli Toast', price: '250.00', description: 'Toast' },
      { name: 'Paneer Toast', price: '270.00', description: 'Toast' },
      { name: 'Avocado Toast', price: '270.00', description: 'Toast' },
      { name: 'Pesto Tomato Toast', price: '250.00', description: 'Toast' },
      { name: 'Cedar Toast', price: '230.00', description: 'Toast' },
    ],
  },
  {
    category: 'Desserts',
    sortOrder: 15,
    items: [
      { name: 'New York Cheesecake', price: '230.00', description: 'Desserts' },
      { name: 'Brownies', price: '190.00', description: 'Desserts' },
      { name: 'Brownie Bowl', price: '420.00', description: 'Desserts' },
      { name: 'Cookie', price: '120.00', description: 'Desserts' },
      { name: 'Croissant', price: '220.00', description: 'Desserts' },
      { name: 'Cookie with Ice Cream', price: '220.00', description: 'Desserts' },
    ],
  },
  {
    category: 'Dessert Add-Ons',
    sortOrder: 16,
    items: [
      { name: 'Milk-Based Add-On (Dessert)', price: '30.00', description: 'Dessert Add-On' },
      { name: 'Tonic-Based Add-On (Dessert)', price: '40.00', description: 'Dessert Add-On' },
      { name: 'Nutella / Biscoff / Blueberry (Dessert)', price: '40.00', description: 'Dessert Add-On' },
    ],
  },
];

export async function seedMenuIfEmpty(): Promise<void> {
  const existingCats = await db.select({ count: sql<number>`count(*)::int` }).from(menuCategories);
  if ((existingCats[0]?.count ?? 0) === 0) {
    await db
      .insert(menuCategories)
      .values(
        KIAAN_MENU_CATALOG.map((c) => ({
          name: c.category,
          sortOrder: c.sortOrder,
          active: true,
        }))
      )
      .onConflictDoNothing();
  }

  const existingProducts = await db.select({ count: sql<number>`count(*)::int` }).from(products);
  if ((existingProducts[0]?.count ?? 0) === 0) {
    const allCats = await db.select().from(menuCategories);
    const catByName = new Map(allCats.map((c) => [c.name, c.id]));

    const productValues = KIAAN_MENU_CATALOG.flatMap((c) =>
      c.items.map((item) => ({
        categoryId: catByName.get(c.category) ?? null,
        name: item.name,
        description: item.description,
        price: item.price,
        taxRate: '5.00',
        isVeg: true,
        available: true,
      }))
    );

    if (productValues.length > 0) {
      await db.insert(products).values(productValues).onConflictDoNothing();
    }
  }
}

async function runSeed() {
  // 1. Ensure Settings row exists
  try {
    const existingSettings = await db.select().from(settings).limit(1);
    if (existingSettings.length === 0) {
      await db.insert(settings).values({
        cafeName: 'KIAAN CAFE',
        tagline: 'A Cozy Kingdom of Flavors',
        address: 'Ground Floor, Via Aroma Piazza, City Center',
        phone: '+91 98765 43210',
        email: 'hello@kiaancafe.in',
        gstin: '',
        logoUrl: '/src/assets/images/kiaan_logo.png',
        defaultTaxRate: '5.00',
        taxEnabled: true,
        taxLabel: 'GST',
        printerPaperWidth: '80mm',
        autoPrintOnLaptop: false,
        billFooterNote: 'Kiaan · Warm Bites. Cozy Vibes.',
        showLogoOnBill: true,
        showGstOnBill: true,
        billPrefix: 'KC',
        loyaltyEnabled: true,
        loyaltyPointsPerBill: 5,
        loyaltyMinBillAmount: '150.00',
      });
    }
  } catch (err) {
    console.warn('Settings seed skipped:', err);
  }

  // 2. Ensure 7 Cafe Tables + Takeaway 1 & Takeaway 2 exist
  try {
    const existingTables = await db.select({ count: sql<number>`count(*)::int` }).from(cafeTables);
    if ((existingTables[0]?.count ?? 0) === 0) {
      const tableRows = [
        ...Array.from({ length: 7 }, (_, idx) => ({
          tableNumber: idx + 1,
          name: `Table ${idx + 1}`,
          capacity: idx < 4 ? 4 : idx === 6 ? 6 : 2,
          status: 'available',
          currentOrderId: null,
        })),
        {
          tableNumber: 8,
          name: 'Takeaway 1',
          capacity: 1,
          status: 'available',
          currentOrderId: null,
        },
        {
          tableNumber: 9,
          name: 'Takeaway 2',
          capacity: 1,
          status: 'available',
          currentOrderId: null,
        },
      ];
      await db.insert(cafeTables).values(tableRows).onConflictDoNothing();
    }
  } catch (err) {
    console.warn('Tables seed skipped:', err);
  }

  // 3. Ensure KIAAN CAFE Menu exists if empty
  await seedMenuIfEmpty();
}

export async function ensureSeeded(): Promise<void> {
  if (seeded) return;
  if (!seedPromise) {
    seedPromise = runSeed()
      .then(() => {
        seeded = true;
      })
      .catch((err) => {
        seedPromise = null;
        console.error('Seed failed:', err);
        throw err;
      });
  }
  await seedPromise;
}
