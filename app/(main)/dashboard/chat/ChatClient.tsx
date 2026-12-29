"use client";

import { useRouter } from "next/navigation";
import { FC, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FaWhatsapp } from "react-icons/fa";
import { FiChevronLeft } from "react-icons/fi";
import { IoChatbubblesOutline, IoLockClosedOutline, IoSend } from "react-icons/io5";

import BookingBreakdown from "@/components/listing/BookingBreakdown";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Heading from "@/components/ui/Heading";
import Input from "@/components/ui/Input";
import Sheet, { SheetTitle } from "@/components/ui/Sheet";
import StoredImage from "@/components/ui/StoredImage";
import Tooltip from "@/components/ui/Tooltip";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { markAsRead, sendChatMessage } from "@/lib/chat/actions";
import type { ChatBooking } from "@/lib/chat/types";
import { CHAT_DAYS_AFTER_COMPLETION } from "@/lib/reservation/status";
import { cn, formatISTDate, formatISTTime } from "@/lib/utils";
import { SafeUser } from "@/types/user";

import { mergeMessages, type Message } from "./chatMessages";
import { useChatChannel } from "./useChatChannel";

interface ChatClientProps {
  initialBooking: ChatBooking;
  profile: SafeUser | null;
  reservationId: string;
}

const MAX_MESSAGE_LENGTH = 2000;
const COUNTER_THRESHOLD = MAX_MESSAGE_LENGTH - 200;
const TIME_FORMAT: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit", hour12: true };

const dayKey = (timestamp: string) => formatISTDate(timestamp);

const ChatClient: FC<ChatClientProps> = ({ initialBooking, profile, reservationId }) => {
  useKeyboardInset(true);
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>(() => initialBooking.messages ?? []);
  const [seededMessages, setSeededMessages] = useState(initialBooking.messages);
  const [newMessage, setNewMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);
  const userId = profile?.id ?? null;
  const addMessages = useCallback(
    (incoming: Message[]) => setMessages((previousMessages) => mergeMessages(previousMessages, incoming)),
    []
  );
  const { isChannelReady, error, setError } = useChatChannel({ reservationId, userId, onMessages: addMessages });

  if (initialBooking.messages !== seededMessages) {
    setSeededMessages(initialBooking.messages);
    addMessages(initialBooking.messages ?? []);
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
      if ("closed" in result) {
        router.refresh();
        return;
      }
      if (!result.success) {
        throw new Error(result.error || "Message could not be sent");
      }
      if (result.data) {
        addMessages([result.data]);
      }
    } catch (err) {
      console.error("[ChatClient] Send message error:", err);
      setNewMessage(trimmedMessage);
      setError("Message could not be sent. Please try again.");
    } finally {
      setIsSending(false);
    }
  };

  const listingTitle = initialBooking.listing?.title ?? initialBooking.counterpartName;
  const propertyImage = initialBooking.listing?.imageSrc?.find(
    (image): image is string => typeof image === "string" && image.trim().length > 0
  );
  const showCounter = newMessage.length >= COUNTER_THRESHOLD;

  const whatsAppLink = initialBooking.counterpartWhatsAppUrl && (
    <Tooltip content={`WhatsApp ${initialBooking.counterpartName}`}>
      <a
        href={initialBooking.counterpartWhatsAppUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`WhatsApp ${initialBooking.counterpartName}`}
        className="inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-full border border-transparent bg-background text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:border-foreground focus-visible:outline-none md:h-10 md:w-auto md:rounded-xl md:border-border md:px-4"
      >
        <FaWhatsapp size={18} className="text-whatsapp" />
        <span className="hidden md:inline">WhatsApp</span>
      </a>
    </Tooltip>
  );

  const bookingDetails = (
    <>
      {propertyImage ? (
        <StoredImage
          src={propertyImage}
          alt={listingTitle}
          width={340}
          height={212}
          sizes="(min-width: 1024px) 340px, 100vw"
          className="aspect-16/10 w-full rounded-lg object-cover max-md:rounded-2xl"
        />
      ) : null}
      <h2 className="mt-3 text-lg font-semibold leading-snug text-foreground">{listingTitle}</h2>
      <BookingBreakdown booking={initialBooking} className="mt-3" />
      <Button variant="outline" href={initialBooking.bookingHref} label="View booking" className="mt-4 w-full max-md:h-12 max-md:rounded-full max-md:text-base" />
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 max-md:gap-0">
      <header className="flex h-16 shrink-0 items-center gap-1 border-b border-border bg-background px-2 md:hidden">
        <Button
          variant="ghost"
          isIconOnly
          rounded
          href={initialBooking.bookingHref.split("?")[0]}
          aria-label="Back"
          icon={FiChevronLeft}
          size="md"
        />
        <Button
          variant="ghost"
          rounded
          className="h-12 min-w-0 flex-1 justify-start gap-3 px-1.5"
          onClick={() => setDetailsOpen(true)}
          aria-label="Booking details"
          aria-haspopup="dialog"
        >
          {propertyImage && (
            <StoredImage src={propertyImage} alt="" width={40} height={40} sizes="40px" className="size-10 shrink-0 rounded-full object-cover" />
          )}
          <span className="truncate text-base font-semibold text-foreground">{initialBooking.counterpartName}</span>
        </Button>
        {whatsAppLink}
      </header>
      <div className="flex items-center justify-between gap-3 max-md:hidden">
        <Heading title={`Chat with ${initialBooking.counterpartName}`} />
        {whatsAppLink}
      </div>
      <div className="flex w-full flex-col gap-4 max-md:min-h-0 max-md:flex-1 lg:min-h-0 lg:flex-1 lg:flex-row">
        <section
          aria-label={`Messages with ${initialBooking.counterpartName}`}
          className="flex h-[70dvh] min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-background max-md:h-auto max-md:flex-1 max-md:rounded-none max-md:border-0 lg:h-auto lg:min-h-112 lg:flex-1"
        >
          <div ref={messagesRef} className="grow overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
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

          <div className="flex-none border-t border-border p-3 max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:p-4">
            {initialBooking.readOnly ? (
              <p className="flex items-center justify-center gap-2 py-1 text-sm text-muted-foreground">
                <IoLockClosedOutline aria-hidden="true" className="size-4 shrink-0" />
                {initialBooking.status === "COMPLETED"
                  ? `This chat closed ${CHAT_DAYS_AFTER_COMPLETION} days after the booking was completed.`
                  : "This chat is closed because the booking is no longer active."}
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
                  className="max-md:rounded-full max-md:pl-1"
                  customRightContent={
                    <Button
                      isIconOnly
                      className="size-9 shrink-0 rounded-lg hover:opacity-90 max-md:rounded-full max-md:-mr-1.5 sm:size-9 disabled:border-muted disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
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
          className="w-full shrink-0 rounded-xl border border-border bg-background p-4 max-md:hidden lg:w-85 lg:overflow-y-auto"
        >
          {bookingDetails}
        </aside>
      </div>
      <Sheet open={detailsOpen} onOpenChange={setDetailsOpen} className="top-auto max-h-[85dvh] md:hidden" aria-describedby={undefined}>
        <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border" />
        <SheetTitle className="sr-only">Booking details</SheetTitle>
        <div className="overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">{bookingDetails}</div>
      </Sheet>
    </div>
  );
};

export default ChatClient;
