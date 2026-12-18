import { ClassSerializerInterceptor, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

export function configureApp(app: NestExpressApplication) {
  const config = app.get(ConfigService);
  const local = config.getOrThrow<boolean>('local');
  app.setGlobalPrefix('api');
  app.use(
    helmet(
      local
        ? {
            strictTransportSecurity: false,
            contentSecurityPolicy: {
              directives: { upgradeInsecureRequests: null },
            },
          }
        : {},
    ),
  );
  app.enableCors({
    origin: config.getOrThrow<string[]>('origins'),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  app.useBodyParser('json', { limit: '64kb' });
  app.useBodyParser('urlencoded', { limit: '64kb', extended: false });
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      transform: true,
      validationError: { target: false, value: false },
    }),
  );

  if (local) {
    const document = new DocumentBuilder()
      .setTitle('Fluently API')
      .setVersion('1.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        'JWT-auth',
      )
      .build();
    SwaggerModule.setup(
      'docs',
      app,
      SwaggerModule.createDocument(app, document),
    );
  }
}
