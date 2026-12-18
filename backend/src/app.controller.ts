import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Controller()
export class AppController {
  constructor(private readonly db: DataSource) {}

  @Get('health')
  async health() {
    try {
      await this.db.query('SELECT 1 FROM languages LIMIT 1');
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}
