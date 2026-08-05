import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserWorkspace } from './workspace.entity';

export type WorkspaceDto = {
  id: string;
  name: string;
  layout: Record<string, unknown>;
  floats: unknown[];
  preset?: string;
  updatedAt: number;
  createdAt: number;
};

@Injectable()
export class WorkspaceService {
  constructor(
    @InjectRepository(UserWorkspace)
    private readonly repo: Repository<UserWorkspace>,
  ) {}

  private toDto(row: UserWorkspace): WorkspaceDto {
    return {
      id: row.id,
      name: row.name,
      layout: row.layout,
      floats: Array.isArray(row.floats) ? row.floats : [],
      preset: row.preset,
      updatedAt: Number(row.clientUpdatedAt) || row.updatedAt.getTime(),
      createdAt: row.createdAt.getTime(),
    };
  }

  async listForUser(userId: number): Promise<WorkspaceDto[]> {
    const rows = await this.repo.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });
    return rows.map((r) => this.toDto(r));
  }

  async upsertForUser(
    userId: number,
    id: string,
    body: {
      name: string;
      layout: Record<string, unknown>;
      floats?: unknown[];
      preset?: string;
      updatedAt?: number;
      createdAt?: number;
    },
  ): Promise<WorkspaceDto> {
    let row = await this.repo.findOne({ where: { id, userId } });
    if (!row) {
      row = this.repo.create({
        id,
        userId,
        name: body.name,
        layout: body.layout,
        floats: body.floats ?? [],
        preset: body.preset ?? 'custom',
        clientUpdatedAt: body.updatedAt ?? Date.now(),
      });
    } else {
      row.name = body.name;
      row.layout = body.layout;
      row.floats = body.floats ?? [];
      row.preset = body.preset ?? row.preset;
      row.clientUpdatedAt = body.updatedAt ?? Date.now();
    }
    const saved = await this.repo.save(row);
    return this.toDto(saved);
  }

  async removeForUser(userId: number, id: string): Promise<void> {
    const row = await this.repo.findOne({ where: { id, userId } });
    if (!row) throw new NotFoundException('Workspace not found');
    await this.repo.remove(row);
  }
}
