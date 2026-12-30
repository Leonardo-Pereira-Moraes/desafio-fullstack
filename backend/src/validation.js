import { z } from 'zod';
import { badRequest } from './errors.js';

const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, ''))
  .refine((v) => v.length === 0 || v.length === 10 || v.length === 11, 'Telefone deve ter 10 ou 11 dígitos');

const STATES = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

const requiredText = (message, max) => z.string(message).trim().min(1, message).max(max, `Use no máximo ${max} caracteres`);

const addressSchema = z.object(
  {
    zip: z
      .string('Informe o CEP')
      .transform((v) => v.replace(/\D/g, ''))
      .refine((v) => v.length === 8, 'CEP deve ter 8 dígitos'),
    street: requiredText('Informe a rua', 120),
    number: requiredText('Informe o número', 10),
    complement: z.string().trim().max(60, 'Use no máximo 60 caracteres').optional(),
    neighborhood: requiredText('Informe o bairro', 80),
    city: requiredText('Informe a cidade', 80),
    state: z.enum(STATES, 'Selecione o estado'),
  },
  'Informe o endereço de entrega',
);

export const createOrderSchema = z.object({
  customer: z.object({
    name: z.string().trim().min(2, 'Informe o nome completo').max(100),
    email: z.string().trim().toLowerCase().email('E-mail inválido').max(120),
    phone: phone.optional(),
  }),
  address: addressSchema,
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1, 'Quantidade mínima é 1').max(10, 'Máximo de 10 por item'),
      }),
    )
    .min(1, 'O pedido precisa ter pelo menos um item')
    .max(20),
});

export const webhookSchema = z.object({
  event_id: z.string().min(1),
  payment_id: z.string().min(1),
  status: z.enum(['APPROVED', 'DECLINED', 'CANCELLED']),
  amount_cents: z.number().int().positive(),
});

export const decisionSchema = z.object({
  decision: z.enum(['approve', 'decline', 'cancel']),
});

export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message,
    }));
    throw badRequest('Dados inválidos', details);
  }
  return result.data;
}
