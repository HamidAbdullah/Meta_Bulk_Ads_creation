import { Body, Controller, Get, NotFoundException, Post, Req, Headers } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { FacebookAuthService } from './facebook-auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { FacebookAuthDto } from './dto/facebook-auth.dto';
import { FirebaseEmailAuthDto } from './dto/firebase-email-auth.dto';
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
  @Post('register')
  @ApiOperation({ summary: 'Register new user' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Login with email and password' })
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.authService.login(dto, req.ip, req.headers['user-agent']);
  }

  @Public()
  @Post('firebase-email')
  @ApiOperation({ summary: 'Create app session from Firebase email authentication' })
  firebaseEmailLogin(@Body() dto: FirebaseEmailAuthDto, @Req() req: Request) {
    return this.authService.firebaseEmailLogin(dto, req.ip, req.headers['user-agent']);
  }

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
}
