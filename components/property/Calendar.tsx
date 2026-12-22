"use client";

import type { EventClickArg, EventContentArg } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { getCalendarEventsAction } from "@/app/actions/calendarActions";
import Modal from '@/components/modals/Modal';
import { formatISTDate, formatISTTime } from '@/lib/utils';
import { openWeekdays } from '@/lib/utils/operationalDays';

interface Event {
    id: string;
    title: string;
    start: string;
    end: string;
    allDay: boolean;
    desc?: string;
}

interface CalendarEventResponse {
    id: string;
    summary?: string;
    start?: {
        dateTime?: string;
        date?: string;
    };
    end?: {
        dateTime?: string;
        date?: string;
    };
    description?: string;
}

interface CalendarProps {
    operationalStart: string;
    operationalEnd: string;
    listingId: string;
    googleCalendarConnected?: boolean;
}

const viewForWidth = () => (window.innerWidth < 768 ? 'listWeek' : 'dayGridMonth');

export default function Calendar({ operationalStart, operationalEnd, listingId, googleCalendarConnected }: CalendarProps) {
    const [events, setEvents] = useState<Event[]>([]);

    const [modalOpen, setModalOpen] = useState(false);
    const [modalData, setModalData] = useState({
        id: '',
        title: '',
        start: '',
        end: '',
        desc: '',
    });

    const [calendarView, setCalendarView] = useState(viewForWidth);

    const renderEventContent = (eventInfo: EventContentArg) => {
        return (
            <div className="flex flex-col min-w-0 py-1 px-1.5">
                {eventInfo.timeText && (
                    <div className="text-[9px] opacity-75 font-bold tracking-tight leading-none mb-1">
                        {eventInfo.timeText}
                    </div>
                )}
                <div className="text-[10px] font-medium truncate">
                    {eventInfo.event.title}
                </div>
            </div>
        );
    };

    useEffect(() => {
        const updateCalendarView = () => setCalendarView(viewForWidth());

        window.addEventListener('resize', updateCalendarView);
        return () => window.removeEventListener('resize', updateCalendarView);
    }, []);

    const headerToolbar =
        calendarView === 'listWeek'
            ? { left: 'prev,next', center: 'title', right: '' }
            : { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay' };

    const businessDays = useMemo(() => openWeekdays(operationalStart, operationalEnd), [operationalStart, operationalEnd]);

    const fetchEvents = useCallback(async () => {
        if (!googleCalendarConnected) return;
        try {
            const data = await getCalendarEventsAction(listingId);

            if (data) {
                const formattedEvents: Event[] = (data as CalendarEventResponse[]).map((event) => ({
                    id: event.id,
                    title: event.summary || 'Busy',
                    start: event.start?.dateTime || event.start?.date || '',
                    end: event.end?.dateTime || event.end?.date || '',
                    allDay: !event.start?.dateTime,
                    desc: event.description || '',
                }));

                const filteredEvents = formattedEvents.filter((event) => {
                    const eventDate = new Date(event.start);
                    return businessDays.includes(eventDate.getDay());
                });

                setEvents(filteredEvents);
            }
        } catch (error: unknown) {
            console.error('Error fetching events:', error);
        }
    }, [listingId, businessDays, googleCalendarConnected]);

    useEffect(() => {
        void fetchEvents();
    }, [fetchEvents]);

    const handleEventClick = (clickInfo: EventClickArg) => {
        setModalData({
            id: clickInfo.event.id,
            title: clickInfo.event.title,
            start: clickInfo.event.startStr,
            end: clickInfo.event.endStr,
            desc: (clickInfo.event.extendedProps as { desc?: string }).desc || '',
        });
        setModalOpen(true);
    };

    return (
        <div className="select-none h-full bg-background rounded-2xl border border-border p-5 max-md:p-4 max-md:[&_.fc-toolbar-title]:text-lg!">
            <FullCalendar
                plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, listPlugin]}
                initialView={calendarView}
                headerToolbar={headerToolbar}
                events={events}
                editable={false}
                selectable={false}
                dayMaxEvents={true}
                weekends={true}
                eventClick={handleEventClick}
                height="auto"
                eventContent={renderEventContent}
                handleWindowResize={true}
                displayEventEnd={true}
                buttonText={{
                    month: "Month",
                    week: "Week",
                    day: "Day",
                    list: "List",
                    today: "Today"
                }}
                eventTimeFormat={{
                    hour: 'numeric',
                    minute: '2-digit',
                    meridiem: 'short'
                }}
                views={{
                    timeGridWeek: { allDaySlot: false },
                    timeGridDay: { allDaySlot: false },
                }}
                businessHours={{
                    daysOfWeek: businessDays,
                    startTime: '00:00',
                    endTime: '24:00',
                }}
            />

            <Modal
                isOpen={modalOpen}
                onCloseAction={() => setModalOpen(false)}
                title="Event details"
                body={
                    <div className="flex flex-col gap-2 min-w-87.5 max-md:min-w-0">
                        <div>
                            <h2 className="text-xl font-semibold">{modalData.title}</h2>
                            <div className="flex gap-2 text-sm place-items-center">
                                <p>
                                    {modalData.start
                                        ? formatISTDate(modalData.start, {
                                            weekday: "long",
                                            month: "long",
                                            day: "numeric",
                                        })
                                        : "N/A"}
                                </p>
                                <span className="rounded-full">&bull;</span>
                                <p>
                                    {modalData.start ? formatISTTime(modalData.start) : "N/A"}{" "}
                                    {" "}
                                    {modalData.end ? formatISTTime(modalData.end) : "N/A"}
                                </p>
                            </div>
                        </div>
                        <div>
                            <p>{modalData.desc}</p>
                        </div>
                    </div>
                }
            />
        </div>
    );
}
