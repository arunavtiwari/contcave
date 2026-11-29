"use client";

import Ably from "ably";
import Image from "next/image";
import { FC, Fragment, useEffect, useMemo, useRef, useState } from "react";
import { FaWhatsapp } from "react-icons/fa";
import { IoChatbubblesOutline, IoLockClosedOutline, IoSend } from "react-icons/io5";

import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Heading from "@/components/ui/Heading";
import Input from "@/components/ui/Input";
import Tooltip from "@/components/ui/Tooltip";
import { markAsRead, sendChatMessage } from "@/lib/chat/actions";
import {
  calculateDurationHours,
  formatBookingDate,
  formatTimeString,
  normalizeAddons,
} from "@/lib/chat/bookingDisplay";
import type { ChatBooking } from "@/lib/chat/types";
import { cn, formatINR, formatISTDate, formatISTTime } from "@/lib/utils";
import { SafeUser } from "@/types/user";

interface ChatClientProps {
  initialBooking: ChatBooking;
  profile: SafeUser | null;
  reservationId: string;
}

const MAX_MESSAGE_LENGTH = 2000;
const COUNTER_THRESHOLD = MAX_MESSAGE_LENGTH - 200;
const TIME_FORMAT: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit", hour12: true };

interface Message {
  id: string;
  text: string;
  senderId: string | null;
  name: string;
  timestamp: string;
}

interface AblyMessageData {
  id?: string;
  text?: string;
  senderId?: string | null;
  name?: string;
  timestamp?: string;
}

interface AblyMessageLike {
  id?: string | null;
  timestamp?: number | null;
  data?: AblyMessageData;
}

function buildMessageId(message: Pick<Message, "text" | "senderId" | "timestamp">) {
  return `${message.timestamp}:${message.senderId || "system"}:${message.text}`;
}

function toChatMessage(message: AblyMessageLike): Message | null {
  if (!message?.data || typeof message.data !== "object") {
    return null;
  }

  const { id, text, senderId, name, timestamp } = message.data;

  if (typeof text !== "string" || (senderId !== null && typeof senderId !== "string")) {
    return null;
  }

  const normalizedTimestamp =
    typeof timestamp === "string" && !Number.isNaN(Date.parse(timestamp))
      ? timestamp
      : typeof message.timestamp === "number"
        ? new Date(message.timestamp).toISOString()
        : new Date().toISOString();
  const messageId =
    typeof id === "string" && id.length > 0
      ? id
      : typeof message.id === "string" && message.id.length > 0
        ? message.id
        : buildMessageId({
          text,
          senderId: senderId || null,
          timestamp: normalizedTimestamp,
        });

  return {
    id: messageId,
    text,
    senderId: senderId || null,
    name: typeof name === "string" && name.trim().length > 0 ? name : "Anonymous",
    timestamp: normalizedTimestamp,
  };
}

function mergeMessages(existing: Message[], incoming: Message[]) {
  const messageMap = new Map<string, Message>();

  for (const message of [...existing, ...incoming]) {
    messageMap.set(message.id, message);
  }

  return Array.from(messageMap.values()).sort(
    (left, right) => new Date(left.timestamp).getTime() - new Date(right.timestamp).getTime()
  );
}

const dayKey = (timestamp: string) => formatISTDate(timestamp);

const ChatClient: FC<ChatClientProps> = ({ initialBooking, profile, reservationId }) => {
  const [messages, setMessages] = useState<Message[]>(() => initialBooking.messages ?? []);
  const [seededMessages, setSeededMessages] = useState(initialBooking.messages);
  const [newMessage, setNewMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isChannelReady, setIsChannelReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ablyRef = useRef<Ably.Realtime | null>(null);
  const channelRef = useRef<Ably.RealtimeChannel | null>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const userId = profile?.id ?? null;

  if (initialBooking.messages !== seededMessages) {
    setSeededMessages(initialBooking.messages);
    setMessages((previousMessages) => mergeMessages(previousMessages, initialBooking.messages ?? []));
  }

  const latestIncomingId = useMemo(
    () => messages.findLast((message) => message.senderId !== userId)?.id ?? null,
    [messages, userId]
  );

  useEffect(() => {
    const list = messagesRef.current;
    list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (reservationId && userId) void markAsRead(reservationId);
  }, [reservationId, userId, latestIncomingId]);

  useEffect(() => {
    if (!reservationId || !userId) {
      setIsChannelReady(false);
      setError("Authentication is required to access this chat.");
      return;
    }

    let isDisposed = false;
    let handleIncomingMessage: ((incoming: AblyMessageLike) => void) | null = null;

    const handleConnectionFailed = () => {
      if (!isDisposed) {
        setIsChannelReady(false);
        setError("Realtime connection failed. Please refresh and try again.");
      }
    };

    const handleConnectionSuspended = () => {
      if (!isDisposed) {
        setIsChannelReady(false);
        setError("Realtime connection was suspended. Trying to recover.");
      }
    };

    const handleConnectionConnected = () => {
      if (!isDisposed) {
        setIsChannelReady(true);
        setError(null);
      }
    };

    const initialize = async () => {
      try {
        setError(null);
        setIsChannelReady(false);

        const ably = new Ably.Realtime({
          authUrl: "/api/ablychat",
          authMethod: "POST",
          authParams: { reservationId },
          clientId: userId,
          useTokenAuth: true,
        });
        ablyRef.current = ably;

        ably.connection.on("failed", handleConnectionFailed);
        ably.connection.on("suspended", handleConnectionSuspended);
        ably.connection.on("connected", handleConnectionConnected);

        const chatChannel = ably.channels.get(`chat:${reservationId}`);
        channelRef.current = chatChannel;

        handleIncomingMessage = (incoming: AblyMessageLike) => {
          if (isDisposed) {
            return;
          }

          const normalized = toChatMessage(incoming);
          if (!normalized) {
            return;
          }

          setMessages((previousMessages) => mergeMessages(previousMessages, [normalized]));
        };

        chatChannel.subscribe("chat", handleIncomingMessage);
        await chatChannel.attach();
        if (isDisposed) return;
        setIsChannelReady(true);

        const history = await chatChannel.history({ limit: 100 });
        const historyMessages = history.items
          .map((message) => toChatMessage(message as AblyMessageLike))
          .filter((message): message is Message => Boolean(message));

        if (!isDisposed) {
          setMessages((previousMessages) => mergeMessages(previousMessages, historyMessages));
        }
      } catch (err) {
        if (isDisposed) {
          return;
        }

        console.error("[ChatClient] Initialization error:", err);
        setError(err instanceof Error ? err.message : "Failed to initialize chat.");
      }
    };

    void initialize();

    return () => {
      isDisposed = true;
      const currentChannel = channelRef.current;
      const currentAbly = ablyRef.current;

      channelRef.current = null;
      ablyRef.current = null;

      if (currentChannel) {
        try {
          if (handleIncomingMessage) currentChannel.unsubscribe("chat", handleIncomingMessage);
          currentChannel.off();
          if (currentChannel.state === "attached" || currentChannel.state === "attaching") {
            void currentChannel.detach().catch(() => undefined);
          }
        } catch (channelError) {
          console.warn("[ChatClient] Ignored Ably channel cleanup error:", channelError);
        }
      }

      if (currentAbly) {
        currentAbly.connection.off();
        setTimeout(() => {
          const connectionState = currentAbly.connection.state;
          if (connectionState === "closed" || connectionState === "closing") return;
          try {
            currentAbly.close();
          } catch (closeError) {
            console.warn("[ChatClient] Ignored Ably close error during cleanup:", closeError);
          }
        }, 0);
      }
    };
  }, [reservationId, userId]);

  const handleSend = async () => {
    const trimmedMessage = newMessage.trim();

    if (!trimmedMessage || !userId || isSending || initialBooking.readOnly) {
      return;
    }

    if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
      setError(`Message is too long. Maximum ${MAX_MESSAGE_LENGTH} characters.`);
      return;
    }

    setIsSending(true);
    setError(null);
    setNewMessage("");

    try {
      const result = await sendChatMessage(reservationId, trimmedMessage);
      if (!result.success) {
        throw new Error(result.error || "Message could not be sent");
      }
      if (result.data) {
        setMessages((previousMessages) => mergeMessages(previousMessages, [result.data]));
      }
    } catch (err) {
      console.error("[ChatClient] Send message error:", err);
      setNewMessage(trimmedMessage);
      setError("Message could not be sent. Please try again.");
    } finally {
      setIsSending(false);
    }
  };

  const addons = normalizeAddons(initialBooking.selectedAddons);
  const addonsCharge = addons.reduce((acc, value) => acc + value.qty * value.price, 0);
  const duration = calculateDurationHours(initialBooking.startTime, initialBooking.endTime);
  const propertyCharge = Math.max(0, initialBooking.totalPrice - addonsCharge);
  const bookingDetails = [
    { label: "Date", value: formatBookingDate(initialBooking.startDate) },
    {
      label: "Time",
      value:
        initialBooking.startTime && initialBooking.endTime
          ? `${formatTimeString(initialBooking.startTime)} – ${formatTimeString(initialBooking.endTime)}`
          : "—",
    },
    { label: "Duration", value: duration > 0 ? `${duration} ${duration === 1 ? "hour" : "hours"}` : "—" },
  ];
  const priceLines = [
    { label: "Studio", value: propertyCharge },
    ...addons.map((addon) => ({
      label: addon.qty > 1 ? `${addon.name} × ${addon.qty}` : addon.name,
      value: addon.qty * addon.price,
    })),
  ];
  const listingTitle = initialBooking.listing?.title ?? initialBooking.counterpartName;
  const propertyImage = initialBooking.listing?.imageSrc?.find(
    (image): image is string => typeof image === "string" && image.trim().length > 0
  );
  const showCounter = newMessage.length >= COUNTER_THRESHOLD;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <Heading title={`Chat with ${initialBooking.counterpartName}`} />
        {initialBooking.counterpartWhatsAppUrl && (
          <Tooltip content={`WhatsApp ${initialBooking.counterpartName}`}>
            <a
              href={initialBooking.counterpartWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`WhatsApp ${initialBooking.counterpartName}`}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:border-foreground focus-visible:outline-none sm:px-4"
            >
              <FaWhatsapp size={18} className="text-whatsapp" />
              <span className="hidden sm:inline">WhatsApp</span>
            </a>
          </Tooltip>
        )}
      </div>
      <div className="flex w-full flex-col gap-4 lg:min-h-0 lg:flex-1 lg:flex-row">
        <section
          aria-label={`Messages with ${initialBooking.counterpartName}`}
          className="flex h-[70dvh] min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-background lg:h-auto lg:min-h-112 lg:flex-1"
        >
          <div ref={messagesRef} className="grow overflow-y-auto px-4 py-5 sm:px-6">
            {messages.length === 0 ? (
              <EmptyState
                size="panel"
                icon={IoChatbubblesOutline}
                title={initialBooking.readOnly ? "No messages" : "No messages yet"}
                subtitle={
                  initialBooking.readOnly
                    ? undefined
                    : `Send ${initialBooking.counterpartName} a message about your booking.`
                }
              />
            ) : (
              <ol className="flex flex-col">
                {messages.map((message, index) => {
                  const previous = messages[index - 1];
                  const next = messages[index + 1];
                  const isNewDay = !previous || dayKey(previous.timestamp) !== dayKey(message.timestamp);
                  const endsRun =
                    !next ||
                    next.senderId !== message.senderId ||
                    dayKey(next.timestamp) !== dayKey(message.timestamp);
                  const isOwn = message.senderId !== null && message.senderId === userId;
                  const isSystem = message.senderId === null;

                  return (
                    <Fragment key={message.id}>
                      {isNewDay && (
                        <li className={cn("text-center text-xs font-medium text-muted-foreground", index > 0 ? "my-6" : "mb-6")}>
                          {dayKey(message.timestamp)}
                        </li>
                      )}
                      {isSystem ? (
                        <li className="my-2 flex justify-center">
                          <p className="max-w-md rounded-xl bg-muted px-4 py-2 text-center text-sm text-muted-foreground">
                            {message.text}
                          </p>
                        </li>
                      ) : (
                        <li className={cn("flex flex-col", isOwn ? "items-end" : "items-start", endsRun ? "mb-4" : "mb-1")}>
                          <p
                            className={cn(
                              "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed md:max-w-md",
                              isOwn ? "bg-foreground text-background" : "bg-muted text-foreground",
                              isOwn && endsRun && "rounded-br-md",
                              !isOwn && endsRun && "rounded-bl-md"
                            )}
                          >
                            {message.text}
                          </p>
                          {endsRun && (
                            <p className="mt-1.5 flex gap-1.5 px-1 text-xs text-muted-foreground">
                              {!isOwn && <span className="font-medium text-foreground">{message.name}</span>}
                              <time dateTime={message.timestamp}>{formatISTTime(message.timestamp, TIME_FORMAT)}</time>
                            </p>
                          )}
                        </li>
                      )}
                    </Fragment>
                  );
                })}
              </ol>
            )}
          </div>

          <div className="flex-none border-t border-border p-3 sm:p-4">
            {initialBooking.readOnly ? (
              <p className="flex items-center justify-center gap-2 py-1 text-sm text-muted-foreground">
                <IoLockClosedOutline aria-hidden="true" className="size-4 shrink-0" />
                This chat is closed because the booking is no longer active.
              </p>
            ) : (
              <>
                <Input
                  id="chat-message"
                  aria-label="Message"
                  size="lg"
                  placeholder={isChannelReady ? "Write a message" : "Connecting…"}
                  value={newMessage}
                  onChange={(event) => {
                    setNewMessage(event.target.value);
                    setError(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void handleSend();
                    }
                  }}
                  disabled={isSending}
                  maxLength={MAX_MESSAGE_LENGTH}
                  autoComplete="off"
                  enterKeyHint="send"
                  data-testid="chat-input"
                  customRightContent={
                    <Button
                      isIconOnly
                      className="size-9 shrink-0 rounded-lg hover:opacity-90 sm:size-9 disabled:border-muted disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
                      onClick={() => {
                        void handleSend();
                      }}
                      disabled={!newMessage.trim() || isSending || !isChannelReady}
                      aria-label="Send message"
                      data-testid="chat-send-button"
                    >
                      <IoSend size={15} />
                    </Button>
                  }
                />
                {(error || showCounter) && (
                  <div className="mt-2 flex items-start justify-between gap-3 px-1 text-xs">
                    <p role="alert" className="font-medium text-danger-text">{error}</p>
                    {showCounter && (
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {newMessage.length}/{MAX_MESSAGE_LENGTH}
                      </span>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        <aside
          aria-label="Booking details"
          className="w-full shrink-0 rounded-xl border border-border bg-background p-4 lg:w-85 lg:overflow-y-auto"
        >
          {propertyImage ? (
            <Image
              src={propertyImage}
              alt={listingTitle}
              width={340}
              height={212}
              sizes="(min-width: 1024px) 340px, 100vw"
              className="aspect-16/10 w-full rounded-lg object-cover"
            />
          ) : null}
          <h2 className="mt-3 text-lg font-semibold leading-snug text-foreground">{listingTitle}</h2>
          <dl className="mt-3 flex flex-col gap-2 text-sm">
            {bookingDetails.map((item) => (
              <div key={item.label} className="flex items-start justify-between gap-4">
                <dt className="text-muted-foreground">{item.label}</dt>
                <dd className="text-right font-medium text-foreground">{item.value}</dd>
              </div>
            ))}
          </dl>
          <dl className="mt-4 flex flex-col gap-2 border-t border-border pt-4 text-sm">
            {priceLines.map((line) => (
              <div key={line.label} className="flex items-start justify-between gap-4">
                <dt className="text-muted-foreground">{line.label}</dt>
                <dd className="text-right tabular-nums text-foreground">{formatINR(line.value)}</dd>
              </div>
            ))}
            <div className="flex items-center justify-between gap-4 text-base font-semibold text-foreground">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatINR(initialBooking.totalPrice)}</dd>
            </div>
          </dl>
          <Button variant="outline" href={initialBooking.bookingHref} label="View booking" className="mt-4 w-full" />
        </aside>
      </div>
    </div>
  );
};

export default ChatClient;
