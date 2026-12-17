import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsDefined, IsEmail, IsInt, IsObject, IsString,
  IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { CreateCheckoutRequestDto } from '@raiz-viva/shared';

const Trim = () => Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value);

export class CheckoutItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  productId!: string;

  @ApiProperty({ minimum: 1, maximum: 99 })
  @IsInt()
  @Min(1)
  @Max(99)
  quantity!: number;
}

export class CustomerInputDto {
  @ApiProperty({ minLength: 2, maxLength: 120 })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ format: 'email', maxLength: 160 })
  @Trim()
  @IsEmail()
  @MaxLength(160)
  email!: string;

  @ApiProperty({ minLength: 7, maxLength: 30 })
  @Trim()
  @IsString()
  @MinLength(7)
  @MaxLength(30)
  phone!: string;
}

export class DeliveryInputDto {
  @ApiProperty({ minLength: 5, maxLength: 200 })
  @Trim()
  @IsString()
  @MinLength(5)
  @MaxLength(200)
  address!: string;

  @ApiProperty({ minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  city!: string;

  @ApiProperty({ minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  department!: string;

  @ApiPropertyOptional({ maxLength: 20 })
  @Trim()
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(20)
  postalCode?: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @Trim()
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class CreateCheckoutDto implements CreateCheckoutRequestDto {
  @ApiProperty({ type: [CheckoutItemDto], minItems: 1, maxItems: 50 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => CheckoutItemDto)
  items!: CheckoutItemDto[];

  @ApiProperty({ type: CustomerInputDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerInputDto)
  customer!: CustomerInputDto;

  @ApiProperty({ type: DeliveryInputDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => DeliveryInputDto)
  delivery!: DeliveryInputDto;

  @ApiProperty({ description: 'Opaque card token', writeOnly: true, maxLength: 255 })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  @Matches(/^(?!(?:\d[ -]?){13,19}$)\S+$/, { message: 'cardToken must be an opaque card token' })
  cardToken!: string;

  @ApiProperty({ minimum: 1, maximum: 12 })
  @IsInt()
  @Min(1)
  @Max(12)
  installments!: number;

  @ApiProperty({ writeOnly: true })
  @Trim()
  @IsString()
  @MinLength(1)
  acceptanceToken!: string;

  @ApiProperty({ writeOnly: true })
  @Trim()
  @IsString()
  @MinLength(1)
  acceptPersonalAuth!: string;
}
