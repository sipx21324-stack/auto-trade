import { api } from "@/lib/api-client";

export type SupportTicketStatus = "OPEN" | "PENDING" | "CLOSED";

export type SupportTicket = {
  id: number;
  userId: number;
  subject: string;
  status: SupportTicketStatus;
  unreadByAdmin: number;
  unreadByUser: number;
  lastMessageAt: string | null;
  createdAt: string;
  updatedAt: string;
  user?: { id: number; name: string; email: string } | null;
};

export type SupportMessage = {
  id: number;
  ticketId: number;
  senderId: number;
  senderRole: "user" | "admin";
  body: string;
  createdAt: string;
};

export type SupportThread = {
  ticket: SupportTicket;
  messages: SupportMessage[];
  user: { id: number; name: string; email: string } | null;
};

export async function fetchSupportUnread(): Promise<{ unread: number }> {
  const { data } = await api.get<{ unread: number }>("/support/unread");
  return data;
}

export async function fetchActiveSupportThread(): Promise<SupportThread | null> {
  const { data } = await api.get<SupportThread | null>("/support/mine/active");
  return data;
}

export async function fetchMyTickets(): Promise<SupportTicket[]> {
  const { data } = await api.get<SupportTicket[]>("/support/mine");
  return data;
}

export async function createSupportTicket(
  subject: string,
  message: string,
): Promise<SupportThread> {
  const { data } = await api.post<{ ticket: SupportTicket; messages: SupportMessage[] }>(
    "/support/tickets",
    { subject, message },
  );
  return {
    ticket: data.ticket,
    messages: data.messages,
    user: null,
  };
}

export async function fetchSupportTicket(id: number): Promise<SupportThread> {
  const { data } = await api.get<SupportThread>(`/support/tickets/${id}`);
  return data;
}

export async function replySupportTicket(
  id: number,
  message: string,
): Promise<{ ticket: SupportTicket; message: SupportMessage }> {
  const { data } = await api.post<{ ticket: SupportTicket; message: SupportMessage }>(
    `/support/tickets/${id}/reply`,
    { message },
  );
  return data;
}

export async function fetchAdminTickets(
  status: string = "ALL",
): Promise<SupportTicket[]> {
  const { data } = await api.get<SupportTicket[]>("/support/admin/tickets", {
    params: { status },
  });
  return data;
}

export async function setSupportTicketStatus(
  id: number,
  status: SupportTicketStatus,
): Promise<SupportTicket> {
  const { data } = await api.patch<SupportTicket>(
    `/support/admin/tickets/${id}/status`,
    { status },
  );
  return data;
}
