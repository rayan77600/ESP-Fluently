import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { validateEnvironment } from './config';
import { AppController } from './app.controller';
import { User } from './entities/user.entity';
import { Event } from './entities/event.entity';
import { Participation } from './entities/participation.entity';
import { Language } from './entities/language.entity';
import { UserLanguage } from './entities/user-language.entity';
import { EventLanguage } from './entities/event-language.entity';
import { Photo } from './entities/photo.entity';
import { Message } from './entities/message.entity';
import { Feedback } from './entities/feedback.entity';
import { Notification } from './entities/notification.entity';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { EventsModule } from './modules/events/events.module';
import { ParticipationsModule } from './modules/participations/participations.module';
import { LanguagesModule } from './modules/languages/languages.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', 'localhost'),
        port: config.getOrThrow<number>('DB_PORT'),
        username: config.get<string>('DB_USERNAME', 'fluently'),
        password: config.getOrThrow<string>('DB_PASSWORD'),
        database: config.get<string>('DB_NAME', 'fluently'),
        entities: [
          User,
          Event,
          Participation,
          Language,
          UserLanguage,
          EventLanguage,
          Photo,
          Message,
          Feedback,
          Notification,
        ],
        synchronize: config.getOrThrow<boolean>('local'),
        logging: false,
      }),
    }),
    AuthModule,
    UsersModule,
    EventsModule,
    ParticipationsModule,
    LanguagesModule,
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
