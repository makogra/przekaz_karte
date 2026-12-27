import { Body, Controller, Get, Inject, Post, Req, UseGuards } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AdminGuard, type AdminRequest } from '../auth/admin.guard';
import { DATABASE } from '../db/database.module';
import type { Database } from '../db/db';
import { categories } from '../db/schema';
import { GameService } from './game.service';

@Controller('api')
export class AdminGameController {
  constructor(
    private readonly games: GameService,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  @Get('categories')
  @UseGuards(AdminGuard)
  async listCategories(): Promise<{ id: string; name: string }[]> {
    const rows = await this.db.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.active, true));
    return rows;
  }

  @Post('games')
  @UseGuards(AdminGuard)
  async createGame(
    @Req() req: AdminRequest,
    @Body()
    body: {
      name: string;
      adminName: string;
      adminAvatar: string;
      password?: string;
      categoryIds: string[];
      skipThreshold?: number;
    },
  ): Promise<{ gameId: string; code: string; adminSeatId: string; adminToken: string }> {
    const adminId = req.adminId!;
    const result = await this.games.adminCreateGame({
      adminId,
      adminName: body.adminName,
      adminAvatar: body.adminAvatar,
      name: body.name,
      password: body.password,
      categoryIds: body.categoryIds,
      skipThreshold: body.skipThreshold ?? 1,
    });
    return result;
  }
}