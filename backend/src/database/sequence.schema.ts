import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { COLLECTIONS } from './collections.js';

@Schema({ collection: COLLECTIONS.sequences, versionKey: false })
export class Sequence {
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: Number, required: true, default: 0 })
  value: number;
}

export const SequenceSchema = SchemaFactory.createForClass(Sequence);
