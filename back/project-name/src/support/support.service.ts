import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../user/user.entity';
import { SupportTicket } from './support-ticket.entity';
import { SupportMessage } from './support-message.entity';
import { isSupportSlug } from '../auth/role-slugs';
import { AdminAlertService } from '../notification/admin-alert.service';

@Injectable()
export class SupportService {
  constructor(
    @InjectRepository(SupportTicket)
    private readonly tickets: Repository<SupportTicket>,
    @InjectRepository(SupportMessage)
    private readonly messages: Repository<SupportMessage>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly adminAlerts: AdminAlertService,
  ) {}

  /** Staff who can see/reply as support (super_admin, admin, support) */
  private isAdmin(user: User) {
    return isSupportSlug(user?.role?.slug);
  }

  async createTicket(user: User, subject: string, body: string) {
    const ticket = await this.tickets.save(
      this.tickets.create({
        userId: user.id,
        subject: subject.trim(),
        status: 'OPEN',
        unreadByAdmin: 1,
        unreadByUser: 0,
        lastMessageAt: new Date(),
      }),
    );

    const message = await this.messages.save(
      this.messages.create({
        ticketId: ticket.id,
        senderId: user.id,
        senderRole: 'user',
        body: body.trim(),
      }),
    );

    this.adminAlerts.notifySupportMessage({
      kind: 'ticket',
      userName: user.name ?? 'User',
      userEmail: user.email,
      userId: user.id,
      ticketId: ticket.id,
      subject: ticket.subject,
      body: message.body,
    });

    return { ticket, messages: [message] };
  }

  async listMine(user: User) {
    return this.tickets.find({
      where: { userId: user.id },
      order: { lastMessageAt: 'DESC', id: 'DESC' },
    });
  }

  /** Active (non-closed) ticket for the floating chat widget */
  async getActiveMine(user: User) {
    const open = await this.tickets
      .createQueryBuilder('t')
      .where('t.userId = :uid', { uid: user.id })
      .andWhere(`t.status IN ('OPEN', 'PENDING')`)
      .orderBy('t.lastMessageAt', 'DESC')
      .addOrderBy('t.id', 'DESC')
      .getOne();
    if (!open) return null;
    return this.getTicketForUser(user, open.id);
  }

  async listAdmin(status?: string) {
    const qb = this.tickets
      .createQueryBuilder('t')
      .orderBy('t.unreadByAdmin', 'DESC')
      .addOrderBy('t.lastMessageAt', 'DESC')
      .addOrderBy('t.id', 'DESC');

    if (status && status !== 'ALL') {
      qb.where('t.status = :status', { status });
    }

    const rows = await qb.getMany();
    const userIds = [...new Set(rows.map((r) => r.userId))];
    const users =
      userIds.length === 0
        ? []
        : await this.users
            .createQueryBuilder('u')
            .where('u.id IN (:...ids)', { ids: userIds })
            .getMany();

    const byId = new Map(users.map((u) => [u.id, u]));
    return rows.map((t) => ({
      ...t,
      user: byId.get(t.userId)
        ? {
            id: byId.get(t.userId)!.id,
            name: byId.get(t.userId)!.name,
            email: byId.get(t.userId)!.email,
          }
        : null,
    }));
  }

  async getTicketForUser(user: User, ticketId: number) {
    const ticket = await this.tickets.findOne({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (ticket.userId !== user.id && !this.isAdmin(user)) {
      throw new ForbiddenException();
    }

    const messages = await this.messages.find({
      where: { ticketId },
      order: { id: 'ASC' },
    });

    // Mark read for the viewer
    if (this.isAdmin(user) && ticket.unreadByAdmin > 0) {
      ticket.unreadByAdmin = 0;
      await this.tickets.save(ticket);
    } else if (!this.isAdmin(user) && ticket.unreadByUser > 0) {
      ticket.unreadByUser = 0;
      await this.tickets.save(ticket);
    }

    const owner = await this.users.findOne({ where: { id: ticket.userId } });
    return {
      ticket,
      messages,
      user: owner
        ? { id: owner.id, name: owner.name, email: owner.email }
        : null,
    };
  }

  async reply(user: User, ticketId: number, body: string) {
    const ticket = await this.tickets.findOne({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundException('Ticket not found');

    const admin = this.isAdmin(user);
    if (!admin && ticket.userId !== user.id) {
      throw new ForbiddenException();
    }
    if (ticket.status === 'CLOSED') {
      throw new ForbiddenException('Ticket is closed');
    }

    const message = await this.messages.save(
      this.messages.create({
        ticketId,
        senderId: user.id,
        senderRole: admin ? 'admin' : 'user',
        body: body.trim(),
      }),
    );

    ticket.lastMessageAt = new Date();
    if (admin) {
      ticket.unreadByUser += 1;
      ticket.status = 'PENDING';
    } else {
      ticket.unreadByAdmin += 1;
      ticket.status = 'OPEN';
    }
    await this.tickets.save(ticket);

    if (!admin) {
      this.adminAlerts.notifySupportMessage({
        kind: 'reply',
        userName: user.name ?? 'User',
        userEmail: user.email,
        userId: user.id,
        ticketId: ticket.id,
        subject: ticket.subject,
        body: message.body,
      });
    }

    return { ticket, message };
  }

  async setStatus(admin: User, ticketId: number, status: SupportTicket['status']) {
    if (!this.isAdmin(admin)) throw new ForbiddenException();
    const ticket = await this.tickets.findOne({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundException('Ticket not found');
    ticket.status = status;
    await this.tickets.save(ticket);
    return ticket;
  }

  async unreadSummary(user: User) {
    if (this.isAdmin(user)) {
      const raw = await this.tickets
        .createQueryBuilder('t')
        .select('COALESCE(SUM(t.unreadByAdmin), 0)', 'unread')
        .addSelect(
          `SUM(CASE WHEN t.status != 'CLOSED' THEN 1 ELSE 0 END)`,
          'openCount',
        )
        .getRawOne<{ unread: string; openCount: string }>();
      return {
        unread: parseInt(raw?.unread ?? '0', 10),
        openCount: parseInt(raw?.openCount ?? '0', 10),
      };
    }

    const raw = await this.tickets
      .createQueryBuilder('t')
      .select('COALESCE(SUM(t.unreadByUser), 0)', 'unread')
      .where('t.userId = :uid', { uid: user.id })
      .andWhere(`t.status != 'CLOSED'`)
      .getRawOne<{ unread: string }>();
    return { unread: parseInt(raw?.unread ?? '0', 10) };
  }
}
