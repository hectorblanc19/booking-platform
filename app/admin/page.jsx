"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { loadAppointmentPages } from "@/lib/business-appointments-pagination.mjs";
export default function AdminPanel() {
  const [businesses, setBusinesses] = useState([]);
  const [barbers, setBarbers] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [appointmentTotal, setAppointmentTotal] = useState(null);
  const [filteredTotal, setFilteredTotal] = useState(0);
  const [appointmentPage, setAppointmentPage] = useState(0);
  const [appointmentLoading, setAppointmentLoading] = useState(true);
  const [appointmentError, setAppointmentError] = useState(false);
  const [adminLoadError, setAdminLoadError] = useState(false);
  const [appointmentsEnabled, setAppointmentsEnabled] = useState(false);
  const [appointmentVersion, setAppointmentVersion] = useState(0);
  const pageSize = 50;
  const [loading, setLoading] = useState(true);
  // Form states
  const [newBusiness, setNewBusiness] = useState("");
  const [newBusinessPhone, setNewBusinessPhone] = useState("");
  const [newBusinessAddress, setNewBusinessAddress] = useState("");
  // ⭐ NEW BUSINESS HOURS
  const [newBusinessOpen, setNewBusinessOpen] = useState("");
  const [newBusinessClose, setNewBusinessClose] = useState("");
  const [newBarberName, setNewBarberName] = useState("");
  const [newBarberEmail, setNewBarberEmail] = useState("");
  const [newBarberBusiness, setNewBarberBusiness] = useState("");
// ⭐ NEW — Barber Address
const [newBarberAddress, setNewBarberAddress] = useState("");
 const [editingBarber, setEditingBarber] = useState(null);
const [editingBusiness, setEditingBusiness] = useState(null);
 // ⭐ NEW STATES
  const [newBarberPhone, setNewBarberPhone] = useState("");
  const [newBarberWorkingDays, setNewBarberWorkingDays] = useState([]);
  // Search / filter
  const [businessSearch, setBusinessSearch] = useState("");
  const [barberSearch, setBarberSearch] = useState("");
  const [appointmentBusinessFilter, setAppointmentBusinessFilter] = useState("");
  const [appointmentProfessionalFilter, setAppointmentProfessionalFilter] = useState("");
  const [appointmentProfessionals, setAppointmentProfessionals] = useState([]);
  // Notifications
  const [message, setMessage] = useState(null);
  useEffect(() => {
    let active = true;

    async function checkAdminAndLoad() {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (!active) return;

      if (userError || !user) {
        window.location.replace("/admin/login");
        return;
      }

      const { data: admin, error: adminError } = await supabase
        .from("admins")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!active) return;

      if (adminError) {
        console.error("Error checking admin access:", adminError);
        alert("Unable to verify admin access.");
        await supabase.auth.signOut();
        window.location.replace("/admin/login");
        return;
      }

      if (!admin) {
        alert("Access denied. FlowPayDR admin account required.");
        await supabase.auth.signOut();
        window.location.replace("/admin/login");
        return;
      }

      await loadAll();
    }

    checkAdminAndLoad();

    return () => {
      active = false;
    };
  }, []);
// ⭐ LOAD ALL — FIXED VERSION
async function loadAll() {
  setLoading(true);
  setAdminLoadError(false);

  try {
    const [biz, bar, professionalOptions, total] = await Promise.all([
      loadAppointmentPages(() =>
        supabase.from("businesses").select("*")
      ),
      loadAppointmentPages(() =>
        supabase.from("barbers").select(`
          id,
          name,
          email,
          phone,
          address,
          business_id,
          working_days,
          payment_status,
          businesses:business_id(name)
        `)
      ),
      loadAppointmentPages(() =>
        supabase.rpc("admin_booking_professional_options")
      ),
      supabase.rpc("admin_booking_professional_page", {
          p_count_only: true
        }).then(({ data, error }) => ({
          count: data?.count,
          error
        }))
    ]);

    if (biz.error || bar.error || professionalOptions.error || total.error) {
      throw biz.error || bar.error || professionalOptions.error || total.error;
    }

    if (!Number.isSafeInteger(total.count)) {
      throw new Error("Appointment count unavailable");
    }

    setBusinesses(biz.data);
    setBarbers(bar.data);

    if (!Array.isArray(professionalOptions.data)) {
      throw new Error("Professional directory unavailable");
    }

    setAppointmentProfessionals(
      [...professionalOptions.data].sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || "")) ||
        a.id.localeCompare(b.id)
      )
    );
    setAppointmentTotal(total.count);
    setAppointmentsEnabled(true);
    setAppointmentVersion(value => value + 1);
  } catch (error) {
    console.error("Admin dashboard lookup failed:", error);
    setAdminLoadError(true);
    setAppointmentsEnabled(false);
  } finally {
    setLoading(false);
  }
}

useEffect(() => {
  if (!appointmentsEnabled) return;

  let active = true;

  async function loadAppointmentPage() {
    setAppointmentLoading(true);
    setAppointmentError(false);

    try {
      const { data: result, error } = await supabase
        .rpc("admin_booking_professional_page", {
          p_business_id: appointmentBusinessFilter || null,
          p_professional_key: appointmentProfessionalFilter || null,
          p_page: appointmentPage,
          p_count_only: false
        });

      const data = result?.appointments;
      const count = result?.count;

      if (!active) return;

      if (error || !Array.isArray(data) ||
          !Number.isSafeInteger(count)) {
        throw error || new Error("Invalid appointment response");
      }

      const finalPage = Math.max(0, Math.ceil(count / pageSize) - 1);

      if (appointmentPage > finalPage) {
        setAppointmentPage(finalPage);
        return;
      }

      setAppointments(data);
      setFilteredTotal(count);
    } catch (error) {
      if (!active) return;

      console.error("Admin appointment page failed:", error);
      setAppointments([]);
      setAppointmentError(true);
    } finally {
      if (active) setAppointmentLoading(false);
    }
  }

  loadAppointmentPage();

  return () => {
    active = false;
  };
}, [
  appointmentsEnabled,
  appointmentVersion,
  appointmentPage,
  appointmentBusinessFilter,
  appointmentProfessionalFilter
]);

  function showMessage(type, text) {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 3000);
  }
  // ⭐ Add Business (UPDATED WITH OPEN/CLOSE TIME)
  async function addBusiness() {
    if (!newBusiness) return alert("Enter business name");
    const { error } = await supabase.from("businesses").insert({
      name: newBusiness,
      phone: newBusinessPhone,
      address: newBusinessAddress,
      owner_id: null,
      open_time: newBusinessOpen,
      close_time: newBusinessClose,
    });
    if (error) {
      console.error("Error adding business:", error);
      showMessage("error", "Error adding business: " + error.message);
      return;
    }
    setNewBusiness("");
    setNewBusinessPhone("");
    setNewBusinessAddress("");
    setNewBusinessOpen("");
    setNewBusinessClose("");
    showMessage("success", "Business added");
    loadAll();
  }
  // ⭐ UPDATED Add Barber — supports independent barbers
  async function addBarber() {
    if (!newBarberName || !newBarberEmail || !newBarberBusiness)
      return alert("Fill all fields");
    // ⭐ Convert "none" → null
    const businessValue =
      newBarberBusiness === "none" ? null : newBarberBusiness;
    const { error } = await supabase.from("barbers").insert({
  name: newBarberName,
  email: newBarberEmail,
  business_id: businessValue,
  phone: newBarberPhone,
  address: newBarberAddress,   // ⭐ REQUIRED
  working_days: newBarberWorkingDays,
});
    if (error) {
      console.error("Error adding barber:", error);
      showMessage("error", "Error adding barber: " + error.message);
      return;
    }
    setNewBarberName("");
    setNewBarberEmail("");
    setNewBarberBusiness("");
    setNewBarberPhone("");
    setNewBarberWorkingDays([]);
    showMessage("success", "Barber added");
    loadAll();
  }
  // ⭐ Delete Business
  async function deleteBusiness(id) {
    if (!confirm("Delete this business?")) return;
    const { error } = await supabase.from("businesses").delete().eq("id", id);
    if (error) {
      console.error("Error deleting business:", error);
      showMessage("error", "Error deleting business: " + error.message);
      return;
    }
    showMessage("success", "Business deleted");
    loadAll();
  }
  // ⭐ Delete Barber
  async function deleteBarber(id) {
    if (!confirm("Delete this barber?")) return;
    const { error } = await supabase.from("barbers").delete().eq("id", id);
    if (error) {
      console.error("Error deleting barber:", error);
      showMessage("error", "Error deleting barber: " + error.message);
      return;
    }
    showMessage("success", "Barber deleted");
    loadAll();
  }

// ==========================================
// BUSINESS BLOCK / UNBLOCK
// ==========================================

async function toggleBusinessBlock(id, currentlyBlocked) {
  const action = currentlyBlocked ? "unblock" : "block";

  if (!window.confirm(`Are you sure you want to ${action} this business?`)) {
    return;
  }

  const { error } = await supabase
    .from("businesses")
    .update({ is_blocked: !currentlyBlocked })
    .eq("id", id);

  if (error) {
    console.error("Error changing business block status:", error);
    showMessage("error", error.message);
    return;
  }

  showMessage(
    "success",
    currentlyBlocked ? "Business unblocked" : "Business blocked"
  );

  await loadAll();
}

  // ⭐ Block Barber
  async function blockBarber(id) {
    const { error } = await supabase
      .from("barbers")
      .update({ payment_status: "unpaid" })
      .eq("id", id);
    if (error) {
      console.error("Error blocking barber:", error);
      showMessage("error", "Error blocking barber: " + error.message);
      return;
    }
    showMessage("success", "Barber blocked");
    loadAll();
  }
 // ⭐ Unblock Barber
async function unblockBarber(id) {
  const { error } = await supabase
    .from("barbers")
    .update({ payment_status: "paid" })
    .eq("id", id);
  if (error) {
    console.error("Error unblocking barber:", error);
    showMessage("error", "Error unblocking barber: " + error.message);
    return;
  }
  showMessage("success", "Barber unblocked");
  loadAll();
}
// ⭐ Save Barber Edit (FINAL FIX)
async function saveBarberEdit() {
  const { id, name, phone, address, map_url } = editingBarber;
  const { error } = await supabase
    .from("barbers")
    .update({ name, phone, address, map_url })
    .eq("id", id);
  if (error) {
    console.error("Error updating barber:", error);
    showMessage("error", "Error updating barber: " + error.message);
    return;
  }
  showMessage("success", "Barber updated");
  setEditingBarber(null);
  loadAll();
}
// ⭐ Save Business Edit (NEW)
async function saveBusinessEdit() {
  const { id, name, phone, address, map_url } = editingBusiness;
  const { error } = await supabase
    .from("businesses")
    .update({ name, phone, address, map_url })
    .eq("id", id);
  if (error) {
    console.error("Error updating business:", error);
    showMessage("error", "Error updating business: " + error.message);
    return;
  }
  showMessage("success", "Business updated");
  setEditingBusiness(null);
  loadAll();
}
if (loading) return <p className="p-6">Loading admin panel...</p>;

if (adminLoadError) return (
  <div className="p-6" role="alert">
    <p>Could not load administration data.</p>
    <button onClick={loadAll} className="underline">Retry</button>
  </div>
);
  // Filtered lists
  const filteredBusinesses = businesses.filter((b) =>
    b.name.toLowerCase().includes(businessSearch.toLowerCase())
  );
  const filteredBarbers = barbers.filter((b) =>
    b.name.toLowerCase().includes(barberSearch.toLowerCase())
  );
  const filteredAppointments = appointments;

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-8 bg-gray-50 min-h-screen">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">FlowPayDR Admin</h1>
          <p className="text-gray-600 text-sm">
            Control center for businesses, barbers, and appointments.
          </p>
        </div>
      <a
          href="/admin/loyalty"
          className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white"
        >
          Loyalty
        </a>
      </header>
      <div className="mt-4">
        <a
          href="/admin/payments"
          className="text-blue-600 underline font-semibold"
        >
          Go to Payment Dashboard
        </a>
      </div>
      {/* Notifications */}
      {message && (
        <div
          className={`p-3 rounded-lg text-sm ${
            message.type === "success"
              ? "bg-green-100 text-green-800 border border-green-200"
              : "bg-red-100 text-red-800 border border-red-200"
          }`}
        >
          {message.text}
        </div>
      )}
      {/* Stats */}
      <section className="grid grid-cols-3 gap-4">
        <div className="p-4 bg-white shadow-sm rounded-xl border border-gray-100">
          <p className="text-xs text-gray-500">Businesses</p>
          <p className="text-2xl font-semibold mt-1">{businesses.length}</p>
        </div>
        <div className="p-4 bg-white shadow-sm rounded-xl border border-gray-100">
          <p className="text-xs text-gray-500">Barbers</p>
          <p className="text-2xl font-semibold mt-1">{barbers.length}</p>
        </div>
        <div className="p-4 bg-white shadow-sm rounded-xl border border-gray-100">
          <p className="text-xs text-gray-500">Appointments</p>
          <p className="text-2xl font-semibold mt-1">{appointmentTotal ?? "-"}</p>
        </div>
      </section>
      {/* Businesses */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Businesses</h2>
          <input
            className="border border-gray-300 rounded-lg px-3 py-1 text-sm bg-white"
            placeholder="Search businesses..."
            value={businessSearch}
            onChange={(e) => setBusinessSearch(e.target.value)}
          />
        </div>
        {/* Add Business Form */}
        <div className="bg-white border border-gray-100 rounded-xl shadow-sm p-4 space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <input
              className="border border-gray-300 p-2 rounded-lg text-sm"
              placeholder="Business name"
              value={newBusiness}
              onChange={(e) => setNewBusiness(e.target.value)}
            />
            <input
              className="border border-gray-300 p-2 rounded-lg text-sm"
              placeholder="Phone"
              value={newBusinessPhone}
              onChange={(e) => setNewBusinessPhone(e.target.value)}
            />
            <input
              className="border border-gray-300 p-2 rounded-lg text-sm"
              placeholder="Address"
              value={newBusinessAddress}
              onChange={(e) => setNewBusinessAddress(e.target.value)}
            />
          </div>
          {/* ⭐ NEW BUSINESS HOURS INPUTS */}
          <div className="grid grid-cols-2 gap-3">
            <input
              className="border border-gray-300 p-2 rounded-lg text-sm"
              type="time"
              value={newBusinessOpen}
              onChange={(e) => setNewBusinessOpen(e.target.value)}
              placeholder="Opening Time"
            />
            <input
              className="border border-gray-300 p-2 rounded-lg text-sm"
              type="time"
              value={newBusinessClose}
              onChange={(e) => setNewBusinessClose(e.target.value)}
              placeholder="Closing Time"
            />
          </div>
          <button
            className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm"
            onClick={addBusiness}
          >
            Add Business
          </button>
        </div>
        {/* Business List */}
<div className="bg-white border border-gray-100 rounded-xl shadow-sm p-4 space-y-2">
  {filteredBusinesses.map((b) => (
    <div
      key={b.id}
      className="flex justify-between items-center border-b last:border-none py-2"
    >
      <div>
        <p className="font-semibold text-sm">{b.name}</p>
        {b.phone && (
          <p className="text-xs text-gray-600">Phone: {b.phone}</p>
        )}
        {b.address && (
          <p className="text-xs text-gray-600">Address: {b.address}</p>
        )}
        {/* ⭐ Google Maps Link */}
        {b.map_url && (
          <a
            href={b.map_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 underline text-xs"
          >
            Open exact location in Google Maps
          </a>
        )}
        {/* ⭐ SHOW BUSINESS HOURS */}
        {b.open_time && b.close_time && (
          <p className="text-xs text-gray-600">
            Hours: {b.open_time} - {b.close_time}
          </p>
        )}
      </div>

      {/* ⭐ EDIT + MANAGE + BLOCK + DELETE BUTTONS */}
<div className="flex gap-3">
  <button
    className="bg-blue-600 text-white px-3 py-1 rounded text-xs"
    onClick={() => setEditingBusiness(b)}
  >
    Edit
  </button>

  <button
    className="bg-purple-600 text-white px-3 py-1 rounded text-xs"
    onClick={() => {
      window.location.href = `/business/${b.id}/dashboard?admin=1`;
    }}
  >
    Manage
  </button>

  {/* BUSINESS BLOCK / UNBLOCK */}
  <button
    className={`px-3 py-1 rounded text-xs text-white ${
      b.is_blocked ? "bg-green-600" : "bg-red-600"
    }`}
    onClick={() => toggleBusinessBlock(b.id, b.is_blocked)}
  >
    {b.is_blocked ? "Unblock" : "Block"}
  </button>

  <button
    className="text-red-600 text-sm"
    onClick={() => deleteBusiness(b.id)}
  >
    Delete
  </button>
</div>
</div>
))}
{filteredBusinesses.length === 0 && (
  <p className="text-xs text-gray-500">No businesses found.</p>
)}
</div>
</section>

{/* ⭐ BARBERS SECTION ⭐ */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Barbers</h2>
          <input
            className="border border-gray-300 rounded-lg px-3 py-1 text-sm bg-white"
            placeholder="Search barbers..."
            value={barberSearch}
            onChange={(e) => setBarberSearch(e.target.value)}
          />
        </div>
        {/* Add Barber Form */}
        <div className="bg-white border border-gray-100 rounded-xl shadow-sm p-4 space-y-3">
          {/* 3-column row */}
          <div className="grid grid-cols-3 gap-3">
            <input
              className="border border-gray-300 p-2 rounded-lg text-sm"
              placeholder="Barber name"
              value={newBarberName}
              onChange={(e) => setNewBarberName(e.target.value)}
            />
            <input
              className="border border-gray-300 p-2 rounded-lg text-sm"
              placeholder="Barber email"
              value={newBarberEmail}
              onChange={(e) => setNewBarberEmail(e.target.value)}
            />
            <select
              className="border border-gray-300 p-2 rounded-lg text-sm bg-white"
              value={newBarberBusiness}
              onChange={(e) => setNewBarberBusiness(e.target.value)}
            >
              <option value="">Select business</option>
              {/* ⭐ Independent Barber Option */}
              <option value="none">Independent Barber</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          {/* Phone Number */}
          <input
            className="border border-gray-300 p-2 rounded-lg text-sm w-full"
            placeholder="Phone number"
            value={newBarberPhone}
            onChange={(e) => setNewBarberPhone(e.target.value)}
          />
{/* Barber Address */}
<input
  className="border border-gray-300 p-2 rounded-lg text-sm w-full"
  placeholder="Address"
  value={newBarberAddress}
  onChange={(e) => setNewBarberAddress(e.target.value)}
/>
          {/* Working Days */}
          <div>
            <p className="text-sm font-semibold mb-1">Working Days</p>
            <div className="grid grid-cols-4 gap-2 text-sm">
              {["mon","tue","wed","thu","fri","sat","sun"].map((day) => (
                <label key={day} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={newBarberWorkingDays.includes(day)}
                    onChange={() => {
                      if (newBarberWorkingDays.includes(day)) {
                        setNewBarberWorkingDays(
                          newBarberWorkingDays.filter((d) => d !== day)
                        );
                      } else {
                        setNewBarberWorkingDays([...newBarberWorkingDays, day]);
                      }
                    }}
                  />
                  {day.toUpperCase()}
                </label>
              ))}
            </div>
          </div>
          <button
            className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm"
            onClick={addBarber}
          >
            Add Barber
          </button>
        </div>
        {/* Barber List */}
        <div className="bg-white border border-gray-100 rounded-xl shadow-sm p-4 space-y-2">
          {filteredBarbers.map((b) => (
            <div
              key={b.id}
              className="flex justify-between items-center border-b last:border-none py-2"
            >
              <div>
                <p className="font-semibold text-sm">{b.name}</p>
                <p className="text-xs text-gray-600">{b.email}</p>
                {b.phone && (
                  <p className="text-xs text-gray-600">Phone: {b.phone}</p>
                )}
                {b.working_days && (
                  <p className="text-xs text-gray-600">
                    Days: {b.working_days.join(", ").toUpperCase()}
                  </p>
                )}
                <p className="text-xs text-gray-600">
                  Business: {b.businesses?.name || "Independent"}
                </p>
                {/* STATUS BADGE */}
                {b.payment_status === "unpaid" ? (
                  <span className="inline-block mt-1 px-2 py-1 text-xs bg-red-100 text-red-700 rounded">
                    BLOCKED
                  </span>
                ) : (
                  <span className="inline-block mt-1 px-2 py-1 text-xs bg-green-100 text-green-700 rounded">
                    ACTIVE
                  </span>
                )}
              </div>
              {/* BUTTONS */}
<div className="flex gap-3">
  {/* EDIT BARBER */}
  <button
    className="bg-blue-600 text-white px-3 py-1 rounded text-xs"
    onClick={() => setEditingBarber(b)}
  >
    Edit
  </button>
  {/* BLOCK BARBER */}
  {b.payment_status !== "unpaid" && (
    <button
      className="bg-red-600 text-white px-3 py-1 rounded text-xs"
      onClick={() => blockBarber(b.id)}
    >
      Block
    </button>
  )}
  {/* UNBLOCK BARBER */}
  {b.payment_status === "unpaid" && (
    <button
      className="bg-green-600 text-white px-3 py-1 rounded text-xs"
      onClick={() => unblockBarber(b.id)}
    >
      Unblock
    </button>
  )}
  {/* DELETE */}
  <button
    className="text-red-600 text-sm"
    onClick={() => deleteBarber(b.id)}
  >
    Delete
  </button>
</div>
</div>
))}
{filteredBarbers.length === 0 && (
  <p className="text-xs text-gray-500">No barbers found.</p>
)}
</div>
</section>
{/* Appointments */}
<section className="space-y-4">
  <div className="flex items-center justify-between">
    <h2 className="text-xl font-semibold">Appointments</h2>
    <div className="flex gap-2">
      <select
        className="border border-gray-300 rounded-lg px-3 py-1 text-sm bg-white"
        value={appointmentBusinessFilter}
        onChange={(e) => {
    setAppointmentPage(0);
    setAppointmentBusinessFilter(e.target.value);
  }}
      >
        <option value="">All businesses</option>
        {businesses.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      <select
        className="border border-gray-300 rounded-lg px-3 py-1 text-sm bg-white"
        value={appointmentProfessionalFilter}
        onChange={(e) => {
    setAppointmentPage(0);
    setAppointmentProfessionalFilter(e.target.value);
  }}
      >
        <option value="">All professionals</option>
        <option value="unassigned">Unassigned</option>
        {appointmentProfessionals.map((professional) => (
          <option key={professional.id} value={professional.id}>
            {professional.name || "Unnamed professional"}
            {" - "}
            {professional.business_name || "Independent"}
            {professional.id.startsWith("barber:") ? " (Legacy barber)" : ""}
          </option>
        ))}
      </select>
    </div>
  </div>
  <div className="bg-white border border-gray-100 rounded-xl shadow-sm p-4 space-y-2">
    {
    appointmentLoading ? (
      <p role="status">Loading appointments...</p>
    ) : appointmentError ? (
      <div role="alert">
        <p>Could not load appointments.</p>
        <button
          className="underline"
          onClick={() => setAppointmentVersion(value => value + 1)}
        >
          Retry
        </button>
      </div>
    ) : null
  }
  {!appointmentLoading && !appointmentError &&
    filteredAppointments.map((a) => (
      <div
        key={a.id}
        className="border-b last:border-none py-3 text-sm"
      >
        <p className="font-semibold">
          {a.date} at {a.time}
        </p>
        <p>
          {a.customer_name} — {a.service}
        </p>
        <p className="text-xs text-gray-600">
          Professional: {a.professional_name} | Business: {a.businesses?.name}
        </p>
      </div>
    ))}
    {!appointmentLoading && !appointmentError && filteredAppointments.length === 0 && (
      <p className="text-xs text-gray-500">No appointments found.</p>
    )}
  </div>
</section>
{!appointmentLoading && !appointmentError && (
    <div className="flex items-center justify-between gap-4">
      <button
        disabled={appointmentPage === 0}
        onClick={() => setAppointmentPage(value => value - 1)}
        className="border rounded px-3 py-2 disabled:opacity-40"
      >
        Previous
      </button>

      <span>
        {filteredTotal} appointments — Page {appointmentPage + 1} of {
          Math.max(1, Math.ceil(filteredTotal / pageSize))
        }
      </span>

      <button
        disabled={(appointmentPage + 1) * pageSize >= filteredTotal}
        onClick={() => setAppointmentPage(value => value + 1)}
        className="border rounded px-3 py-2 disabled:opacity-40"
      >
        Next
      </button>
    </div>
  )}
{/* ⭐ EDIT BARBER MODAL ⭐ */}
{editingBarber && (
  <div className="fixed inset-0 bg-black bg-opacity-40 flex items-center justify-center">
    <div className="bg-white p-6 rounded-xl w-96 space-y-3 shadow-lg">
      <h3 className="text-lg font-semibold">Edit Barber</h3>
      {/* Name */}
      <input
        className="border p-2 rounded w-full"
        value={editingBarber.name || ""}
        onChange={(e) =>
          setEditingBarber({ ...editingBarber, name: e.target.value })
        }
      />
      {/* Phone */}
      <input
        className="border p-2 rounded w-full"
        value={editingBarber.phone || ""}
        onChange={(e) =>
          setEditingBarber({ ...editingBarber, phone: e.target.value })
        }
      />
      {/* Address */}
      <input
        className="border p-2 rounded w-full"
        value={editingBarber.address || ""}
        onChange={(e) =>
          setEditingBarber({ ...editingBarber, address: e.target.value })
        }
      />
      {/* Google Maps URL */}
      <input
        className="border p-2 rounded w-full"
        placeholder="Google Maps URL (Pin)"
        value={editingBarber.map_url || ""}
        onChange={(e) =>
          setEditingBarber({ ...editingBarber, map_url: e.target.value })
        }
      />
      {/* ⭐ Latitude */}
      <input
        className="border p-2 rounded w-full"
        placeholder="Latitude"
        value={editingBarber.lat || ""}
        onChange={(e) =>
          setEditingBarber({ ...editingBarber, lat: e.target.value })
        }
      />
      {/* ⭐ Longitude */}
      <input
        className="border p-2 rounded w-full"
        placeholder="Longitude"
        value={editingBarber.lng || ""}
        onChange={(e) =>
          setEditingBarber({ ...editingBarber, lng: e.target.value })
        }
      />
     {/* ⭐ GET COORDINATES BUTTON (IMPROVED FOR USA + DOMINICAN REPUBLIC + GOOGLE MAP URL) */}
<button
  className="bg-blue-600 text-white px-4 py-2 rounded w-full"
  type="button"
  onClick={async () => {
    try {
      let addr = editingBarber.address.trim();
      // ⭐ AUTO‑FIX COMMON U.S. ISSUES
      addr = addr.replace(/booklyn/i, "Brooklyn");
      // ⭐ AUTO‑ADD COUNTRY IF MISSING
      const lower = addr.toLowerCase();
      const isDR =
        lower.includes("santo domingo") ||
        lower.includes("santiago") ||
        lower.includes("la vega") ||
        lower.includes("san cristobal") ||
        lower.includes("bonao") ||
        lower.includes("moca") ||
        lower.includes("puerto plata") ||
        lower.includes("san pedro") ||
        lower.includes("higuey") ||
        lower.includes("romana") ||
        lower.includes("barahona");
      const hasCountry =
        lower.includes("dominican") ||
        lower.includes("usa") ||
        lower.includes("united states");
      if (!hasCountry) {
        addr += isDR ? ", Dominican Republic" : ", USA";
      }
      // ⭐ FETCH COORDINATES (WITH REQUIRED USER‑AGENT)
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          addr
        )}`,
        {
          headers: {
            "User-Agent": "FlowPayDR/1.0 (contact: info@flowpaydr.com)"
          }
        }
      );
      const data = await response.json();
      if (data.length > 0) {
        const { lat, lon } = data[0];
        // ⭐ AUTO‑GENERATE GOOGLE MAPS URL
        const autoMapUrl = `https://www\.google.com/maps?q=${lat},${lon}`;
        // ⭐ UPDATE LOCAL STATE
        setEditingBarber({
          ...editingBarber,
          lat,
          lng: lon,
          map_url: autoMapUrl,
        });
        // ⭐ AUTO‑SAVE DIRECTLY TO SUPABASE
        const { error } = await supabase
          .from("barbers")
          .update({ lat, lng: lon, map_url: autoMapUrl })
          .eq("id", editingBarber.id);
        if (error) {
          alert("Coordinates found but could not save to Supabase.");
          return;
        }
        alert("Coordinates + Google Maps URL saved!");
      } else {
        alert("Address not found. Please adjust it.");
      }
    } catch (err) {
      alert("Error fetching coordinates.");
    }
  }}
>
  Get Coordinates Automatically
</button>
      {/* Save */}
      <button
        className="bg-green-600 text-white px-4 py-2 rounded w-full"
        onClick={async () => {
          const { id, name, phone, address, map_url, lat, lng } = editingBarber;
          const { error } = await supabase
            .from("barbers")
            .update({ name, phone, address, map_url, lat, lng })
            .eq("id", id);
          if (error) {
            alert("Error updating barber");
            return;
          }
          alert("Barber updated");
          setEditingBarber(null);
          loadAll();
        }}
      >
        Save Changes
      </button>
      {/* Cancel */}
      <button
        className="text-red-600 text-sm w-full mt-2"
        onClick={() => setEditingBarber(null)}
      >
        Cancel
      </button>
    </div>
  </div>
)}
{/* ⭐ EDIT BUSINESS MODAL ⭐ */}
{editingBusiness && (
  <div className="fixed inset-0 bg-black bg-opacity-40 flex items-center justify-center">
    <div className="bg-white p-6 rounded-xl w-96 space-y-3 shadow-lg">
      <h3 className="text-lg font-semibold">Edit Business</h3>
      <input
        className="border p-2 rounded w-full"
        value={editingBusiness.name || ""}
        onChange={(e) =>
          setEditingBusiness({ ...editingBusiness, name: e.target.value })
        }
      />
      <input
        className="border p-2 rounded w-full"
        value={editingBusiness.phone || ""}
        onChange={(e) =>
          setEditingBusiness({ ...editingBusiness, phone: e.target.value })
        }
      />
      <input
        className="border p-2 rounded w-full"
        value={editingBusiness.address || ""}
        onChange={(e) =>
          setEditingBusiness({ ...editingBusiness, address: e.target.value })
        }
      />
      <input
        className="border p-2 rounded w-full"
        placeholder="Google Maps URL (Pin)"
        value={editingBusiness.map_url || ""}
        onChange={(e) =>
          setEditingBusiness({ ...editingBusiness, map_url: e.target.value })
        }
      />
      <button
        className="bg-green-600 text-white px-4 py-2 rounded w-full"
        onClick={saveBusinessEdit}
      >
        Save Changes
      </button>
      <button
        className="text-red-600 text-sm w-full mt-2"
        onClick={() => setEditingBusiness(null)}
      >
        Cancel
      </button>
    </div>
  </div>
)}
</div>
);
}
