import { prisma } from "@/lib/prisma";

type Notice = {
  userId: string;
  type: string;
  title: string;
  message: string;
  href?: string;
  preference?: "notifyUploadStatus" | "notifyLiveEvents" | "notifyPublishing";
};

export async function notifyUser(input: Notice) {
  try {
    if (input.preference) {
      const user = await prisma.user.findUnique({
        where: { id: input.userId },
        select: {
          notifyUploadStatus: true,
          notifyLiveEvents: true,
          notifyPublishing: true,
        },
      });
      if (!user || !user[input.preference]) return;
    }
    await prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        href: input.href ?? null,
      },
    });
  } catch (error) {
    // Notification failures must never interrupt uploads, publishing or live setup.
    console.error("[notifications] Could not save notification:", error);
  }
}
