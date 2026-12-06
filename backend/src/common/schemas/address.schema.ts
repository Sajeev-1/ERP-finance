import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ _id: false })
export class Address {
  @Prop({ type: String, trim: true }) line1: string;
  @Prop({ type: String, trim: true }) line2?: string;
  @Prop({ type: String, trim: true }) city: string;
  @Prop({ type: String }) district: string;
  @Prop({ type: String }) province: string;
  @Prop({ type: String }) postalCode?: string;
}
export const AddressSchema = SchemaFactory.createForClass(Address);
