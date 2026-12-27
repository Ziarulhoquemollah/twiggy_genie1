import { Router } from 'express';
import { AddToCartSchema, UpdateCartItemSchema } from '@twiggy/shared';
import { requireAuth } from '../middleware/auth.js';
import {
  addToCart,
  clearCart,
  getFormattedCart,
  removeCartItem,
  updateCartItem,
} from '../services/cartService.js';

export const cartRouter = Router();

cartRouter.use(requireAuth);

cartRouter.get('/', async (req, res, next) => {
  try {
    const cart = await getFormattedCart(req.user!);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

cartRouter.post('/add', async (req, res, next) => {
  try {
    const parsed = AddToCartSchema.parse(req.body);
    const cart = await addToCart(req.user!, {
      dishId: parsed.dish_id,
      quantity: parsed.quantity,
      replaceCart: parsed.replace_cart,
    });
    res.status(201).json(cart);
  } catch (err) {
    next(err);
  }
});

cartRouter.put('/update', async (req, res, next) => {
  try {
    const parsed = UpdateCartItemSchema.parse(req.body);
    const cart = await updateCartItem(req.user!, {
      itemId: parsed.item_id,
      dishId: parsed.dish_id,
      quantity: parsed.quantity,
    });
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

cartRouter.delete('/remove/:itemId', async (req, res, next) => {
  try {
    const cart = await removeCartItem(req.user!, req.params.itemId);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

cartRouter.delete('/clear', async (req, res, next) => {
  try {
    const cart = await clearCart(req.user!);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});
