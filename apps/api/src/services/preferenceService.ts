import type { User } from '@prisma/client';
import { prisma } from '../db.js';

/**
 * G2: Preference memory derived from a user's past non-cancelled orders.
 */
export async function getUserPreferences(user: User) {
  const orders = await prisma.order.findMany({
    where: {
      userId: user.id,
      status: { not: 'CANCELLED' },
    },
    include: {
      restaurant: true,
      items: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 25,
  });

  const restaurantCounts = new Map<string, { id: string; name: string; cuisine: string; count: number }>();
  const dishCounts = new Map<string, { dish_id: string; name: string; restaurant_id: string; restaurant_name: string; count: number }>();
  const cuisineCounts = new Map<string, number>();

  for (const order of orders) {
    const r = order.restaurant;
    const prevR = restaurantCounts.get(r.id);
    restaurantCounts.set(r.id, {
      id: r.id,
      name: r.name,
      cuisine: r.cuisine,
      count: (prevR?.count ?? 0) + 1,
    });
    cuisineCounts.set(r.cuisine, (cuisineCounts.get(r.cuisine) ?? 0) + 1);

    for (const item of order.items) {
      const prevD = dishCounts.get(item.dishId);
      dishCounts.set(item.dishId, {
        dish_id: item.dishId,
        name: item.dishName,
        restaurant_id: r.id,
        restaurant_name: r.name,
        count: (prevD?.count ?? 0) + item.quantity,
      });
    }
  }

  return {
    total_past_orders: orders.length,
    top_restaurants: [...restaurantCounts.values()].sort((a, b) => b.count - a.count).slice(0, 5),
    top_cuisines: [...cuisineCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([cuisine, count]) => ({ cuisine, count })),
    usual_dishes: [...dishCounts.values()].sort((a, b) => b.count - a.count).slice(0, 5),
  };
}
