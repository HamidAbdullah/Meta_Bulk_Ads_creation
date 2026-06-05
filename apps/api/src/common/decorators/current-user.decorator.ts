import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface AuthUser {
  id: string;
  email: string;
  roleId: string;
  /** Platform role (SUPER_ADMIN | USER) */
  roleName: string;
  orgId: string;
  orgRole: string;
  orgName: string;
  /** Organization-scoped permissions for tenant API */
  permissions: string[];
  isPlatformSuperAdmin: boolean;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
