import { z } from 'zod';
import { TransactionStatus } from '../enums/transaction-status.enum.js';

export const DELIVERY_STATUSES = ['PENDING', 'CONFIRMED', 'CANCELLED'] as const;

export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const deliveryStatusSchema = z.enum(DELIVERY_STATUSES);

export const transactionStatusSchema = z.enum([
  TransactionStatus.PENDING,
  TransactionStatus.APPROVED,
  TransactionStatus.DECLINED,
  TransactionStatus.VOIDED,
  TransactionStatus.ERROR,
]);

export interface AcceptanceTokensDto {
  acceptanceToken: string;
  acceptancePermalink: string;
  personalDataAuthToken: string;
  personalDataAuthPermalink: string;
}

export const acceptanceTokensSchema = z.object({
  acceptanceToken: z.string().min(1),
  acceptancePermalink: z.string().url(),
  personalDataAuthToken: z.string().min(1),
  personalDataAuthPermalink: z.string().url(),
});

export interface CheckoutItemRequestDto {
  productId: string;
  quantity: number;
}

export const checkoutItemRequestSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
});

export interface CustomerInputDto {
  fullName: string;
  email: string;
  phone: string;
}

export const customerInputSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(7).max(30),
});

export interface DeliveryInputDto {
  address: string;
  city: string;
  department: string;
  postalCode?: string;
  notes?: string;
}

export const deliveryInputSchema = z.object({
  address: z.string().trim().min(5).max(200),
  city: z.string().trim().min(2).max(100),
  department: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().max(20).optional(),
  notes: z.string().trim().max(300).optional(),
});

export interface CreateCheckoutRequestDto {
  items: CheckoutItemRequestDto[];
  customer: CustomerInputDto;
  delivery: DeliveryInputDto;
  cardToken: string;
  installments: number;
  acceptanceToken: string;
  acceptPersonalAuth: string;
}

export const createCheckoutRequestSchema = z.object({
  items: z.array(checkoutItemRequestSchema).min(1).max(50),
  customer: customerInputSchema,
  delivery: deliveryInputSchema,
  cardToken: z.string().trim().min(1).max(255),
  installments: z.number().int().min(1).max(12),
  acceptanceToken: z.string().trim().min(1),
  acceptPersonalAuth: z.string().trim().min(1),
});

export interface TransactionItemSummaryDto {
  productId: string;
  productName: string;
  productSlug: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export const transactionItemSummarySchema = z.object({
  productId: z.string().uuid(),
  productName: z.string().min(1),
  productSlug: z.string().min(1),
  quantity: z.number().int().min(1),
  unitPriceCents: z.number().int().nonnegative(),
  lineTotalCents: z.number().int().nonnegative(),
});

export interface CheckoutDeliverySummaryDto {
  address: string;
  city: string;
  department: string;
  postalCode: string | null;
  notes: string | null;
  status: DeliveryStatus;
}

export const checkoutDeliverySummarySchema = z.object({
  address: z.string().min(1),
  city: z.string().min(1),
  department: z.string().min(1),
  postalCode: z.string().nullable(),
  notes: z.string().nullable(),
  status: deliveryStatusSchema,
});

export interface CheckoutResultDto {
  transactionId: string;
  reference: string;
  gatewayTransactionId: string | null;
  status: TransactionStatus;
  statusMessage: string | null;
  currency: string;
  subtotalCents: number;
  baseFeeCents: number;
  shippingFeeCents: number;
  totalAmountCents: number;
  customer: CustomerInputDto;
  delivery: CheckoutDeliverySummaryDto;
  items: TransactionItemSummaryDto[];
  createdAt: string;
  updatedAt: string;
}

export const checkoutResultSchema = z.object({
  transactionId: z.string().uuid(),
  reference: z.string().min(1),
  gatewayTransactionId: z.string().nullable(),
  status: transactionStatusSchema,
  statusMessage: z.string().nullable(),
  currency: z.string().min(1),
  subtotalCents: z.number().int().nonnegative(),
  baseFeeCents: z.number().int().nonnegative(),
  shippingFeeCents: z.number().int().nonnegative(),
  totalAmountCents: z.number().int().nonnegative(),
  customer: customerInputSchema,
  delivery: checkoutDeliverySummarySchema,
  items: z.array(transactionItemSummarySchema),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
