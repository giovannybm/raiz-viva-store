import { Controller, Get, Header, Param } from '@nestjs/common';
import { ApiBadGatewayResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { CheckoutResultDto } from '@raiz-viva/shared';
import { GetTransactionStatusUseCase } from '../../../application/checkout/get-transaction-status.use-case';
import { match } from '../../../domain/common/result';
import { ADDRESS_MASK } from '../../observability/pci-redaction';

function maskName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? '';
  return first ? `${first} ***` : '***';
}

function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.trim().split('@');
  if (!domain) return '***';
  const prefix = local.slice(0, 1) || '*';
  return `${prefix}***@${domain}`;
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 2) return '***';
  return `${'*'.repeat(Math.max(4, digits.length - 2))}${digits.slice(-2)}`;
}

export function minimizePublicTransaction(order: CheckoutResultDto): CheckoutResultDto {
  return {
    ...order,
    customer: {
      fullName: maskName(order.customer.fullName),
      email: maskEmail(order.customer.email),
      phone: maskPhone(order.customer.phone),
    },
    delivery: {
      status: order.delivery.status,
      address: ADDRESS_MASK,
      city: order.delivery.city,
      department: order.delivery.department,
      postalCode: null,
      notes: null,
    },
  };
}

@ApiTags('transactions')
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly getStatus: GetTransactionStatusUseCase) {}

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read a checkout and reconcile a pending payment',
    description: 'Returns payment/delivery status with masked customer and address fields to minimize public PII exposure.',
  })
  @ApiOkResponse({ description: 'Persisted checkout with current payment and delivery status (masked PII)' })
  @ApiNotFoundResponse({ description: 'Transaction was not found' })
  @ApiBadGatewayResponse({ description: 'Gateway returned inconsistent transaction details' })
  async status(@Param('id') id: string): Promise<CheckoutResultDto> {
    return match(await this.getStatus.execute(id), {
      ok: (value) => minimizePublicTransaction(value),
      err: (error) => { throw error; },
    });
  }
}
