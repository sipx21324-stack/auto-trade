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
 *
 * Roles:
 *  - super_admin — Super Admin (full)
 *  - admin       — Admin (staff / “kids” access)
 *  - support     — Support (chat replies)
 *  - user        — regular end users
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
    // Legacy: single "Administrator" slug=admin with * → Super Admin
    const legacyAdmin = await this.roles.findOne({ where: { slug: 'admin' } });
    const superExists = await this.roles.findOne({
      where: { slug: 'super_admin' },
    });
    if (
      legacyAdmin &&
      !superExists &&
      (legacyAdmin.name === 'Administrator' ||
        (legacyAdmin.permissions ?? []).includes('*'))
    ) {
      legacyAdmin.slug = 'super_admin';
      legacyAdmin.name = 'Super Admin';
      legacyAdmin.permissions = ['*'];
      await this.roles.save(legacyAdmin);
      this.logger.log('Migrated role admin → super_admin (Super Admin)');
    }

    const defaults: Array<Pick<Role, 'name' | 'slug' | 'permissions'>> = [
      {
        name: 'Super Admin',
        slug: 'super_admin',
        permissions: ['*'],
      },
      {
        name: 'Admin',
        slug: 'admin',
        permissions: ['panel', 'accounts', 'trades'],
      },
      {
        name: 'Support',
        slug: 'support',
        permissions: ['support'],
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

    const superRole = await this.roles.findOne({
      where: { slug: 'super_admin' },
    });
    if (!superRole) {
      this.logger.error('Super Admin role missing; cannot seed admin user');
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    let admin = await this.users.findOne({ where: { email } });
    if (!admin) {
      admin = this.users.create({
        name: 'Super Admin',
        email,
        password: passwordHash,
        roleId: superRole.id,
      });
      await this.users.save(admin);
      this.logger.log(`Seeded super admin user ${email}`);
      return;
    }

    let changed = false;

    const passwordMatches = admin.password
      ? await bcrypt.compare(password, admin.password)
      : false;
    if (!passwordMatches) {
      admin.password = passwordHash;
      changed = true;
      this.logger.log(`Synced admin password for ${email}`);
    }

    if (admin.roleId !== superRole.id) {
      admin.roleId = superRole.id;
      changed = true;
      this.logger.log(`Restored super_admin role on ${email}`);
    }

    if (changed) {
      await this.users.save(admin);
    }
  }
}
