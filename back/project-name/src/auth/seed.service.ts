import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { Role } from '../role/role.entity';
import { User } from '../user/user.entity';

/**
 * Ensures baseline roles + a super-admin user exist after DB wipe / first boot.
 * Credentials come from ADMIN_EMAIL / ADMIN_PASSWORD (with local defaults).
 */
@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(Role)
    private readonly roles: Repository<Role>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    await this.ensureRoles();
    await this.ensureAdmin();
  }

  private async ensureRoles() {
    const defaults: Array<Pick<Role, 'name' | 'slug' | 'permissions'>> = [
      {
        name: 'Administrator',
        slug: 'admin',
        permissions: ['*'],
      },
      {
        name: 'User',
        slug: 'user',
        permissions: ['user:read'],
      },
    ];

    for (const role of defaults) {
      const exists = await this.roles.findOne({ where: { slug: role.slug } });
      if (!exists) {
        await this.roles.save(this.roles.create(role));
        this.logger.log(`Seeded role "${role.slug}"`);
      }
    }
  }

  private async ensureAdmin() {
    const email =
      this.config.get<string>('ADMIN_EMAIL')?.trim() || 'admin@autotrade.com';
    const password =
      this.config.get<string>('ADMIN_PASSWORD')?.trim() || 'Admin123!';

    const adminRole = await this.roles.findOne({ where: { slug: 'admin' } });
    if (!adminRole) {
      this.logger.error('Admin role missing; cannot seed admin user');
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    let admin = await this.users.findOne({ where: { email } });
    if (!admin) {
      admin = this.users.create({
        name: 'Super Admin',
        email,
        password: passwordHash,
        roleId: adminRole.id,
      });
      await this.users.save(admin);
      this.logger.log(`Seeded admin user ${email}`);
      return;
    }

    let changed = false;

    // Keep bootstrap password in sync with ADMIN_PASSWORD after DB rebuilds.
    const passwordMatches = await bcrypt.compare(password, admin.password);
    if (!passwordMatches) {
      admin.password = passwordHash;
      changed = true;
      this.logger.log(`Synced admin password for ${email}`);
    }

    // Existing account without admin role (e.g. after roles wipe) — restore it.
    if (admin.roleId !== adminRole.id) {
      admin.roleId = adminRole.id;
      changed = true;
      this.logger.log(`Restored admin role on ${email}`);
    }

    if (changed) {
      await this.users.save(admin);
    }
  }
}
