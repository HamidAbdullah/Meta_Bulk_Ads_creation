import { Body, Controller, Delete, Get, Headers, NotFoundException, Post } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { FacebookAuthService } from './facebook-auth.service';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { FacebookAuthDto } from './dto/facebook-auth.dto';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private facebookAuthService: FacebookAuthService,
  ) {}

  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Refresh access token' })
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Public()
  @Post('logout')
  @ApiOperation({ summary: 'Logout' })
  logout(@Body() dto: RefreshTokenDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user profile' })
  me(@CurrentUser() user: AuthUser) {
    return this.authService.getProfile(user.id);
  }

  @Public()
  @Get('facebook/debug')
  @ApiOperation({ summary: 'Facebook auth diagnostic (Firebase flow)' })
  facebookDebug() {
    if (process.env.NODE_ENV === 'production') {
      throw new NotFoundException();
    }
    return this.facebookAuthService.getDebugInfo();
  }

  @Public()
  @Post('facebook')
  @ApiOperation({
    summary: 'Authenticate with Facebook access token (from Firebase Facebook Provider)',
  })
  async facebookLogin(
    @Body() dto: FacebookAuthDto,
    @Headers('authorization') authorization?: string,
  ) {
    const linkToUserId = this.facebookAuthService.resolveUserIdFromAuthorization(authorization);
    return this.facebookAuthService.authenticateWithFacebook(dto, linkToUserId);
  }

  @Delete('account')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete the current account and revoke connected Meta data' })
  deleteAccount(@CurrentUser() user: AuthUser) {
    return this.facebookAuthService.deleteAccount(user.id);
  }

  @Public()
  @Post('facebook/data-deletion')
  @ApiOperation({ summary: 'Meta signed data-deletion callback' })
  facebookDataDeletion(@Body() body: { signed_request?: string }) {
    if (!body.signed_request) {
      throw new NotFoundException('signed_request is required');
    }
    return this.facebookAuthService.processDataDeletionCallback(body.signed_request);
  }

  @Public()
  @Post('facebook/deauthorize')
  @ApiOperation({ summary: 'Meta signed deauthorization callback' })
  facebookDeauthorization(@Body() body: { signed_request?: string }) {
    if (!body.signed_request) {
      throw new NotFoundException('signed_request is required');
    }
    return this.facebookAuthService.processDataDeletionCallback(
      body.signed_request,
      'facebook_deauthorization',
    );
  }
}
