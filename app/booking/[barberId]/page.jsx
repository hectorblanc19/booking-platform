"use client";

import { getPublicBusySlots } from "@/lib/public-booking-availability";
import { useEffect, useRef, useState } from "react";

import { useParams } from "next/navigation";

import { supabase } from "@/lib/supabaseClient";
import { loadAppointmentPages } from "@/lib/business-appointments-pagination.mjs";

// ⭐ FIX: Add this function right here

function getDayNameFromDate(dateString) {

  // Prevent timezone shift by forcing midnight local time

  const date = new Date(dateString + "T00:00:00");

  return date.toLocaleDateString("en-US", { weekday: "long" }).toLowerCase();

}

function formatTime(timeStr) {

  if (!timeStr) return "";

  const [hoursString, minutes] = timeStr.split(":");

  let hours = Number(hoursString);

  if (Number.isNaN(hours)) return timeStr;

  const ampm = hours >= 12 ? "PM" : "AM";

  hours = hours % 12 || 12;

  return `${hours}:${minutes} ${ampm}`;

}

// ⭐ Visual Time Slot Component

function TimeSlot({ time, selected, onSelect }) {

  return (

    <button

      onClick={() => onSelect(time)}

      className={`px-4 py-2 rounded-xl border text-center

        ${selected === time ? "bg-black text-white" : "bg-white text-black"}

      `}

    >

      {formatTime(time)}

    </button>

  );

}

// Bilingual dictionary

const t = {

  en: {

    title: "Book with",

    business: "Business",

    service: "Service",

    date: "Date",

    time: "Time",

    name: "Your Name",

    phone: "Phone",

    email: "Email",

    notes: "Notes",

    book: "Book Appointment",

    lang: "Language",

    selectService: "Select a service",

    describeService: "Describe the service",

    writeHere: "Write the service here...",

    fillAll: "Please fill all fields",

    error: "Error creating appointment",

    slotTaken: "This time is already booked. Please choose another time.",

    selectTime: "Select a time",

    blockedDay: "The barber has blocked this day and is not available.",

  },

  es: {

    title: "Reservar con",

    business: "Negocio",

    service: "Servicio",

    date: "Fecha",

    time: "Hora",

    name: "Tu Nombre",

    phone: "Teléfono",

    email: "Correo",

    notes: "Notas",

    book: "Reservar Cita",

    lang: "Idioma",

    selectService: "Seleccione un servicio",

    describeService: "Describa el servicio",

    writeHere: "Escriba el servicio aquí...",

    fillAll: "Por favor complete todos los campos",

    error: "Error creando la cita",

    slotTaken: "Esta hora ya está reservada. Por favor elija otra hora.",

    selectTime: "Seleccione una hora",

    blockedDay: "El barbero ha bloqueado este día y no está disponible.",

  },

};

// Service dropdown options

const SERVICE_OPTIONS = [

  { value: "Haircut", es: "Corte", duration: 30 },

  { value: "Beard", es: "Barba", duration: 20 },

  { value: "Haircut + Beard", es: "Corte + Barba", duration: 45 },

  { value: "Fade", es: "Fade", duration: 40 },

  { value: "Other", es: "Otro", duration: 0 },

];

export default function BookingPage() {

  const { barberId } = useParams();

  // D'Nane migrated from the legacy barber system to the new provider system.
  // Keep old customer links working by redirecting them to the new booking page.
  useEffect(() => {
    if (barberId === "62ad8e27-dcaf-4768-9f6f-bc1fcca9556f") {
      window.location.replace(
        "/business/9f3b70de-3cfd-4bfd-82b7-22b9ca2e4088/booking?provider=95801521-18c7-40f0-b044-beacccec446a&start=true"
      );
    }
  }, [barberId]);

console.log("barberId:", barberId);

 // ⭐ Language from URL first, browser fallback

const [lang, setLang] = useState("es");

useEffect(() => {

  const params = new URLSearchParams(

    window.location.search

  );

  const urlLang = params.get("lang");

  if (urlLang === "es" || urlLang === "en") {

    setLang(urlLang);

    return;

  }

  const browserLang =

    navigator.language

      ?.toLowerCase()

      .startsWith("es")

      ? "es"

      : "en";

  setLang(browserLang);

}, []);

const tr = t[lang];

const [barber, setBarber] = useState(null);

const [service, setService] = useState("");

const [date, setDate] = useState("");

const [time, setTime] = useState("");

const [availableTimes, setAvailableTimes] = useState([]);

const [customerName, setCustomerName] = useState("");

const [customerPhone, setCustomerPhone] = useState("");

const [customerEmail, setCustomerEmail] = useState("");

const [notes, setNotes] = useState("");

const [loading, setLoading] = useState(true);

const [loadingTimes, setLoadingTimes] = useState(false);

const [booking, setBooking] = useState(false);

const bookingLockRef = useRef(false);

  // ⭐ Reviews state

const [reviews, setReviews] = useState([]);
  const [reviewError, setReviewError] = useState(false);

const [showReviews, setShowReviews] = useState(false);   // ⭐ ADD THIS LINE

useEffect(() => {

  if (
    barberId &&
    barberId !== "62ad8e27-dcaf-4768-9f6f-bc1fcca9556f"
  ) {

    loadBarber();

  }

}, [barberId]);

// ⭐ Load reviews AFTER barberId is available

useEffect(() => {

  if (
    barberId &&
    barberId !== "62ad8e27-dcaf-4768-9f6f-bc1fcca9556f"
  ) {

    loadReviews();

  }

}, [barberId]);

 async function loadBarber() {

  const { data, error } = await supabase

    .from("barbers")

    .select(`

      id,

      name,

      email,

      phone,

      address,

      map_url,

      business_id,

      photo_url,

      payment_status,

      working_days,

      haircut_price,

      beard_price,

      combo_price,

      businesses(*)

    `)

    .eq("id", barberId)

    .single();

  if (!error) {

  setBarber({

    ...data,

    haircut_price: Number(data.haircut_price),

    beard_price: Number(data.beard_price),

    combo_price: Number(data.combo_price)

  });

}

setLoading(false);

if (data?.payment_status === "unpaid") {

  setBarber(prev => ({ ...prev, blocked: true }));

}

}

  // ⭐ Load reviews

  async function loadReviews() {

    setReviewError(false);

    const { data, error } = await loadAppointmentPages(() =>
      supabase.from("ratings")
        .select("id, rating, review_text, created_at")
        .eq("barber_id", barberId)
    );

    setReviewError(Boolean(error));

    setReviews((data || []).sort((a, b) =>
      String(b.created_at || "").localeCompare(String(a.created_at || "")) ||
      a.id.localeCompare(b.id)
    ));

  }

  // ⭐ Available times logic (unchanged)

  async function loadAvailableTimes(selectedDate) {

    if (!selectedDate) return;

    setLoadingTimes(true);

   const dayOfWeek = getDayNameFromDate(selectedDate);

    const { data: availability } = await supabase

      .from("barber_availability")

      .select("*")

      .eq("barber_id", barberId)

      .eq("day_of_week", dayOfWeek)

      .single();

    if (!availability || availability.is_closed) {

      setAvailableTimes([]);

      setLoadingTimes(false);

      return;

    }

    let slots = [];

    let current = new Date(`${selectedDate}T${availability.start_time}`);

    const end = new Date(`${selectedDate}T${availability.end_time}`);

    const selectedDuration =

      SERVICE_OPTIONS.find(s => s.value === service)?.duration || 60;

   while (true) {

  const slotEnd = new Date(current.getTime() + selectedDuration * 60 * 1000);

  // ⭐ Only allow slots that END before closing time

  if (slotEnd > end) break;

  const slotStr = current.toLocaleTimeString("en-US", {

    hour: "2-digit",

    minute: "2-digit",

    hour12: false,

  });

  slots.push(slotStr);

  current = slotEnd;

}

    // ⭐ Load existing appointments

const { data: appointments, error: appointmentError } =
  await getPublicBusySlots("barber", barberId, selectedDate);

if (appointmentError) {
  console.error("Appointment availability lookup failed:", appointmentError);

  setAvailableTimes([]);
  setTime("");
  setLoadingTimes(false);

  alert(
    lang === "es"
      ? "No se pudo verificar la disponibilidad. Intenta otra vez."
      : "Could not verify availability. Please try again."
  );

  return;
}

// ⭐ FIX: Remove slots that partially overlap with existing appointments

if (appointments && appointments.length > 0) {

  slots = slots.filter(slot => {

    const [slotHour, slotMin] = slot.split(":");

    const slotStart = new Date(`${selectedDate}T${slotHour}:${slotMin}:00`);

    const slotEnd = new Date(

      slotStart.getTime() +

        (SERVICE_OPTIONS.find(s => s.value === service)?.duration || 60) *

          60 *

          1000

    );

    for (const appt of appointments) {

      const existingStart = new Date(`${appt.date}T${appt.time}`);

      const existingEnd = new Date(

        existingStart.getTime() + (appt.duration || 60) * 60 * 1000

      );

      // ⭐ TRUE overlap logic

      if (existingStart < slotEnd && existingEnd > slotStart) {

        return false; // remove this slot

      }

    }

    return true; // keep slot

  });

}

// ⭐ Blocked hours

const { data: blocks, error: blockError } = await loadAppointmentPages(() => supabase

  .from("barber_blocks")

  .select("*")

  .eq("barber_id", barberId)

  .eq("date", selectedDate));

    if (blockError) {
      console.error("Blocked hours lookup failed:", blockError);
      setAvailableTimes([]);
      setTime("");
      setLoadingTimes(false);
      alert(lang === "es"
        ? "No se pudo verificar la disponibilidad."
        : "Could not verify availability.");
      return;
    }

if (blocks && blocks.length > 0) {

  blocks.forEach(block => {

    const blockStart = block.start_time.slice(0, 5);

    const blockEnd = block.end_time.slice(0, 5);

    slots = slots.filter(t => !(t >= blockStart && t < blockEnd));

  });

}

// ⭐ Remove past times if booking today

const today = new Date().toLocaleDateString("en-CA");

if (selectedDate === today) {

  const now = new Date();

  const currentTime = now.toLocaleTimeString("en-US", {

    hour: "2-digit",

    minute: "2-digit",

    hour12: false,

  });

  slots = slots.filter(slot => slot >= currentTime);

}

setAvailableTimes(slots);

setLoadingTimes(false);

  }

  async function createAppointment() {

    if (!service || !date || !time || !customerName || !customerPhone || !customerEmail) {

      alert(tr.fillAll);

      return;

    }

    if (bookingLockRef.current) return;

    bookingLockRef.current = true;

    setBooking(true);

    const bookingRequestId = crypto.randomUUID();

    try {

      const cleanCustomerPhone = String(customerPhone).replace(/\D/g, "");

      const selectedPrice =

        service === "Haircut"

          ? barber.haircut_price

          : service === "Beard"

            ? barber.beard_price

            : service === "Haircut + Beard"

              ? barber.combo_price

              : 0;

      const selectedDuration =

        SERVICE_OPTIONS.find((s) => s.value === service)?.duration || 60;

      const formattedTime = time.length === 5 ? `${time}:00` : time;

      const response = await fetch("/api/book", {

        method: "POST",

        headers: { "Content-Type": "application/json" },

        body: JSON.stringify({

          business: barber.business_id,
          currency: barber.businesses?.currency || "DOP",

          barber: barberId,

          service,

          date,

          time: formattedTime,

          duration: selectedDuration,

          customer_name: customerName,

          customer_email: customerEmail,

          customer_phone: cleanCustomerPhone,

          notes,

          lang,

          price: selectedPrice,

          booking_request_id: bookingRequestId,

        }),

      });

      const result = await response.json();

      if (!response.ok || !result.success) {

        bookingLockRef.current = false;

        setBooking(false);


  if (result.code === "CURRENCY_CHANGED") {
    alert(lang === "es"
      ? "La moneda del negocio ha cambiado. Revisa los precios nuevamente."
      : "The business currency has changed. Please review the prices again.");
    window.location.reload();
    return;
  }

        if (result?.code === "SLOT_TAKEN") {

          alert(tr.slotTaken);

          setTime("");

          await loadAvailableTimes(date);

          return;

        }

        console.error("Booking API error:", result);

        alert(tr.error);

        return;

      }

      const secret = result?.appointment?.secret_link || result?.secret_link;

      if (!secret) {

        throw new Error("Booking succeeded but no secret_link was returned.");

      }

      window.location.replace(`/customer/${secret}?lang=${lang}`);

    } catch (error) {

      console.error("Unexpected booking error:", error);

      bookingLockRef.current = false;

      setBooking(false);

      alert(tr.error);

    }

  }

  if (loading) return <p className="p-6">Loading...</p>;

  if (!barber) return <p className="p-6">Barber not found.</p>;

  if (barber?.payment_status === "unpaid" || barber?.blocked) {

    return (

      <div className="p-6 text-center">

        <h1 className="text-2xl font-bold text-red-600">Barber Unavailable</h1>

        <p>This barber is currently blocked by the administrator.</p>

      </div>

    );

  }

  return (

    <div className="max-w-xl mx-auto p-6">

      {/* ⭐ Language Switch */}

      <div className="flex justify-end gap-2 mb-4">

        <span className="text-sm">{tr.lang}:</span>

        <button

          className={`px-2 py-1 rounded ${lang === "es" ? "bg-black text-white" : "bg-gray-200"}`}

          onClick={() => setLang("es")}

        >

          ES

        </button>

        <button

          className={`px-2 py-1 rounded ${lang === "en" ? "bg-black text-white" : "bg-gray-200"}`}

          onClick={() => setLang("en")}

        >

          EN

        </button>

      </div>

      {/* ⭐ Barber Header */}

<div className="flex items-center gap-4 mb-6 mt-2 p-4 bg-white rounded-xl shadow-sm">

  <img

    src={barber.photo_url || "/default-barber.png"}

    alt={barber.name}

    className="w-20 h-20 rounded-full object-cover border shadow"

  />

  <div>

    <h1 className="text-2xl font-bold">

      {tr.title} {barber.name}

    </h1>

    {/* ⭐ Business Barber */}

    {barber.businesses ? (

      <>

        <p className="text-gray-500">

          {tr.business}: {barber.businesses.name}

        </p>

        {barber.businesses.address && (

          <p className="text-sm text-gray-500">📍 {barber.businesses.address}</p>

        )}

        {barber.businesses.phone && (

          <p className="text-sm text-gray-500">📞 {barber.businesses.phone}</p>

        )}

        {/* ⭐ Google Maps URL (Business) */}

        {barber.map_url && (

          <a

            href={barber.map_url}

            target="_blank"

            rel="noopener noreferrer"

            className="text-blue-600 underline text-sm mt-1 inline-block"

          >

            {lang === "es"

              ? "Ver ubicación exacta en Google Maps"

              : "Open exact location in Google Maps"}

          </a>

        )}

      </>

    ) : (

      /* ⭐ Independent Barber */

      <>

        <p className="text-gray-500">

          {tr.business}: Independent Barber

        </p>

        {barber.address && (

          <p className="text-sm text-gray-500">📍 {barber.address}</p>

        )}

        {barber.phone && (

          <p className="text-sm text-gray-500">📞 {barber.phone}</p>

        )}

        {/* ⭐ Google Maps URL (Independent Barber) */}

        {barber.map_url && (

          <a

            href={barber.map_url}

            target="_blank"

            rel="noopener noreferrer"

            className="text-blue-600 underline text-sm mt-1 inline-block"

          >

            {lang === "es"

              ? "Ver ubicación exacta en Google Maps"

              : "Open exact location in Google Maps"}

          </a>

        )}

      </>

    )}

  </div>

</div>

{/* ⭐ Barber Rating Summary (compact + toggle) */}

<div className="mb-6 p-4 bg-white rounded-xl shadow">

  <h2 className="text-xl font-bold mb-2">

    {lang === "en" ? "Barber Rating" : "Calificación del Barbero"}

  </h2>

  {reviewError ? (
    <p role="alert">
      {lang === "es"
        ? "No se pudieron cargar las reseñas."
        : "Could not load reviews."}
    </p>
  ) : reviews.length > 0 ? (

    <>

      <p className="text-lg font-semibold">

        ⭐ {(reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)} / 5

      </p>

      <p className="text-gray-600 text-sm">

        {reviews.length} {lang === "en" ? "reviews" : "reseñas"}

      </p>

      <button

        className="mt-2 text-blue-600 underline text-sm"

        onClick={() => setShowReviews(!showReviews)}

      >

        {showReviews

          ? lang === "en" ? "Hide Reviews" : "Ocultar Reseñas"

          : lang === "en" ? "Show Reviews" : "Mostrar Reseñas"}

      </button>

    </>

  ) : (

    <p className="text-gray-500 text-sm">

      {lang === "en" ? "No reviews yet" : "No hay reseñas todavía"}

    </p>

  )}

</div>

{/* ⭐ Reviews Section (hidden by default, limited to 5) */}

{showReviews && (

  <div className="mb-6 p-4 bg-white rounded-xl shadow">

    <h2 className="text-xl font-bold mb-3">

      {lang === "en" ? "Reviews" : "Reseñas"}

    </h2>

    {reviews.slice(0, 5).map((rev, index) => (

      <div key={index} className="mb-4 border-b pb-3">

        <p className="text-yellow-500 font-bold">

          ⭐ {rev.rating} / 5

        </p>

       <p className="text-gray-700 mt-1 text-sm">

  “{rev.review_text || (lang === "en" ? "No comment" : "Sin comentario")}”

</p>

        <p className="text-gray-400 text-xs mt-1">

          {new Date(rev.created_at).toLocaleDateString()}

        </p>

      </div>

    ))}

  </div>

)}

      {/* ⭐ Service */}

      <div className="mt-4">

        <label className="block mb-1">{tr.service}</label>

        <select

          className="w-full p-3 border rounded-xl"

          onChange={(e) => setService(e.target.value)}

        >

          <option value="">{tr.selectService}</option>

          {SERVICE_OPTIONS.map((opt) => (

            <option key={opt.value} value={opt.value}>

              {lang === "en"

                ? `${opt.value} — ${opt.duration} min`

                : `${opt.es} — ${opt.duration} min`}

            </option>

          ))}

        </select>

      </div>

      {service === "Other" && (

        <div className="mt-4">

          <label className="block mb-1">{tr.describeService}</label>

          <textarea

            className="w-full p-3 border rounded-xl"

            placeholder={tr.writeHere}

            onChange={(e) => setNotes(e.target.value)}

          />

        </div>

      )}

      {/* ⭐ Date */}

      <div className="mt-4">

        <label className="block mb-1">{tr.date}</label>

        <input

          type="date"

          className="w-full p-3 border rounded-xl"

          min={new Date().toLocaleDateString("en-CA")}

          onChange={(e) => {

            const raw = e.target.value;

            const normalized = new Date(raw + "T00:00:00").toLocaleDateString("en-CA");

            setDate(normalized);

            loadAvailableTimes(normalized);

          }}

        />

      </div>

      {date && availableTimes.length === 0 && !loadingTimes && (

        <div className="mt-4 p-4 bg-red-100 border border-red-300 rounded-xl text-red-700">

          <p>{tr.blockedDay}</p>

        </div>

      )}

      {/* ⭐ Time Slots */}

      {!loadingTimes && availableTimes.length > 0 && (

        <div className="grid grid-cols-3 gap-3 mt-4">

          {availableTimes.map((t) => (

            <TimeSlot

              key={t}

              time={t}

              selected={time}

              onSelect={setTime}

            />

          ))}

        </div>

      )}

      {/* ⭐ Customer Info */}

      <div className="mt-4">

        <label className="block mb-1">{tr.name}</label>

        <input

          type="text"

          className="w-full p-3 border rounded-xl"

          onChange={(e) => setCustomerName(e.target.value)}

        />

      </div>

      <div className="mt-4">

        <label className="block mb-1">{tr.phone}</label>

        <input

          type="tel"

          className="w-full p-3 border rounded-xl"

          onChange={(e) => setCustomerPhone(e.target.value)}

        />

      </div>

      <div className="mt-4">

        <label className="block mb-1">{tr.email}</label>

        <input

          type="email"

          className="w-full p-3 border rounded-xl"

          onChange={(e) => setCustomerEmail(e.target.value)}

        />

      </div>

      {service !== "Other" && (

        <div className="mt-4">

          <label className="block mb-1">{tr.notes}</label>

          <textarea

            className="w-full p-3 border rounded-xl"

            onChange={(e) => setNotes(e.target.value)}

          />

        </div>

      )}

      {/* ⭐ Book Button */}

      <button

          className={`mt-6 w-full text-white py-3 rounded-xl ${booking ? "bg-blue-400 cursor-not-allowed" : "bg-blue-600"}`}

          onClick={createAppointment}

          disabled={booking}

        >

          {booking ? (lang === "es" ? "Reservando..." : "Booking...") : tr.book}

        </button>

    </div>

  );

}
