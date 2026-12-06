import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { Strategy } from 'passport-local';
import type { UserDocument } from '../../users/schemas/user.schema.js';
import { AuthService } from '../auth.service.js';
import { requestMeta } from '../request-meta.js';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy, 'local') {
  constructor(private readonly auth: AuthService) {
    super({ usernameField: 'email', passwordField: 'password', passReqToCallback: true });
  }

  validate(req: Request, email: string, password: string): Promise<UserDocument> {
    return this.auth.validateCredentials(email, password, requestMeta(req));
  }
}
