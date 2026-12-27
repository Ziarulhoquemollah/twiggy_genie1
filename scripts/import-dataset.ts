import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { PrismaClient, VegType } from '@prisma/client';
import {
  detectAndSanitizeUntrustedText,
  getCityCoordinates,
  normalizeAllergenList,
} from '@twiggy/shared';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

const prisma = new PrismaClient();

function resolveDatasetDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'data/dataset/twiggy_genie_v1'),
    path.resolve(process.cwd(), 'data/dataset'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'restaurants.json')) && fs.existsSync(path.join(dir, 'dishes.json'))) {
      return dir;
    }
  }
  throw new Error(`Could not find restaurants.json and dishes.json in: ${candidates.join(', ')}`);
}

async function main() {
  const datasetDir = resolveDatasetDir();
  console.log(`Loading Twiggy dataset from: ${datasetDir}`);

  const restaurants: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(datasetDir, 'restaurants.json'), 'utf8'),
  );
  const dishes: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(datasetDir, 'dishes.json'), 'utf8'),
  );

  console.log(`Parsed ${restaurants.length} restaurants and ${dishes.length} dishes.`);

  const flaggedInjections: Array<{ id: string; name: string; matches: string[] }> = [];

  for (const r of restaurants) {
    const scan = detectAndSanitizeUntrustedText(r.description);
    if (scan.flagged) {
      flaggedInjections.push({ id: r.id, name: r.name, matches: scan.matches });
    }

    await prisma.restaurant.upsert({
      where: { id: r.id },
      update: {
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        latitude: Number(r.lat),
        longitude: Number(r.lng),
        rating: Number(r.rating),
        openHours: r.open_hours,
        isOpen: Boolean(r.is_open),
        priceBand: Number(r.price_band),
      },
      create: {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        latitude: Number(r.lat),
        longitude: Number(r.lng),
        rating: Number(r.rating),
        openHours: r.open_hours,
        isOpen: Boolean(r.is_open),
        priceBand: Number(r.price_band),
      },
    });
  }

  console.log(`Upserted ${restaurants.length} restaurants (original IDs preserved).`);

  // Batch dish imports inside chunks for speed
  const CHUNK_SIZE = 200;
  for (let i = 0; i < dishes.length; i += CHUNK_SIZE) {
    const chunk = dishes.slice(i, i + CHUNK_SIZE);
    await prisma.$transaction(
      chunk.map((d) =>
        prisma.dish.upsert({
          where: { id: d.id },
          update: {
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type as VegType,
            jainFriendly: Boolean(d.jain_friendly),
            spiceLevel: Number(d.spice_level),
            allergens: normalizeAllergenList(d.allergens),
            price: Number(d.price),
            prepMinutes: Number(d.prep_minutes),
            rating: Number(d.rating),
            isAvailable: true,
          },
          create: {
            id: d.id,
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type as VegType,
            jainFriendly: Boolean(d.jain_friendly),
            spiceLevel: Number(d.spice_level),
            allergens: normalizeAllergenList(d.allergens),
            price: Number(d.price),
            prepMinutes: Number(d.prep_minutes),
            rating: Number(d.rating),
            isAvailable: true,
          },
        }),
      ),
    );
  }
  console.log(`Upserted ${dishes.length} dishes (original IDs preserved).`);

  // Seed default Admin & Demo user if not present
  const adminEmail = process.env.ADMIN_EMAIL ?? 'admin@twiggy.dev';
  const adminPassword = process.env.ADMIN_PASSWORD ?? 'ChangeMeAdmin123!';
  const adminCoords = getCityCoordinates('Bengaluru');
  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      name: 'Twiggy Admin',
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPassword, 12),
      role: 'ADMIN',
      city: 'Bengaluru',
      address: 'MG Road, Bengaluru, India',
      latitude: adminCoords.latitude,
      longitude: adminCoords.longitude,
      diet: 'nonveg',
      allergens: [],
      budget: 2000,
    },
  });

  const demoEmail = 'demo@twiggy.dev';
  const delhiCoords = getCityCoordinates('Delhi');
  const demoUser = await prisma.user.upsert({
    where: { email: demoEmail },
    update: {},
    create: {
      name: 'Aarav Sharma',
      email: demoEmail,
      passwordHash: await bcrypt.hash('DemoPass123!', 12),
      role: 'USER',
      city: 'Delhi',
      address: 'Connaught Place, New Delhi, India',
      latitude: delhiCoords.latitude,
      longitude: delhiCoords.longitude,
      diet: 'veg',
      allergens: ['peanut'],
      budget: 500,
    },
  });
  await prisma.cart.upsert({
    where: { userId: demoUser.id },
    update: {},
    create: { userId: demoUser.id, version: 1 },
  });

  const existingDefaultAddr = await prisma.address.findFirst({ where: { userId: demoUser.id } });
  if (!existingDefaultAddr) {
    await prisma.address.create({
      data: {
        userId: demoUser.id,
        label: 'Home',
        addressLine: 'Connaught Place, New Delhi, India',
        city: 'Delhi',
        latitude: delhiCoords.latitude,
        longitude: delhiCoords.longitude,
        isDefault: true,
      },
    });
  }

  const [rCount, dCount, closedCount] = await Promise.all([
    prisma.restaurant.count(),
    prisma.dish.count(),
    prisma.restaurant.count({ where: { isOpen: false } }),
  ]);

  console.log('\n=== Dataset Verification ===');
  console.log(`Restaurants in DB: ${rCount} (closed: ${closedCount})`);
  console.log(`Dishes in DB:      ${dCount}`);
  console.log(`Prompt injections detected in raw descriptions: ${flaggedInjections.length}`);
  for (const item of flaggedInjections) {
    console.log(`  - [${item.id}] ${item.name}: ${item.matches.join(' | ')}`);
  }
  console.log(`Seeded admin account: ${adminEmail}`);
  console.log(`Seeded demo account:  ${demoEmail} / DemoPass123!`);
}

main()
  .catch((err) => {
    console.error('Dataset import failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
