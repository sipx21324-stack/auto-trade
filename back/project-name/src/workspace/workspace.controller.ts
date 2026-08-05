import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { User } from '../user/user.entity';
import { WorkspaceService } from './workspace.service';

@ApiTags('workspaces')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('workspaces')
export class WorkspaceController {
  constructor(private readonly service: WorkspaceService) {}

  @Get()
  @ApiOperation({ summary: 'List trading workspaces for current user' })
  list(@Request() req: { user: User }) {
    return this.service.listForUser(req.user.id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Create or update a workspace layout' })
  upsert(
    @Request() req: { user: User },
    @Param('id') id: string,
    @Body()
    body: {
      name: string;
      layout: Record<string, unknown>;
      floats?: unknown[];
      preset?: string;
      updatedAt?: number;
      createdAt?: number;
    },
  ) {
    return this.service.upsertForUser(req.user.id, id, body);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a workspace' })
  remove(@Request() req: { user: User }, @Param('id') id: string) {
    return this.service.removeForUser(req.user.id, id);
  }
}
