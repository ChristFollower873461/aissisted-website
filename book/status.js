(function () {
  const root = document.getElementById("booking-state");
  if (!root) return;

  const heading = document.getElementById("state-heading");
  const description = document.getElementById("state-description");
  const meta = document.getElementById("state-meta");
  const pill = document.getElementById("state-pill");
  const query = new URLSearchParams(window.location.search);
  const bookingId = query.get("booking_id") || "";
  const sessionId = query.get("session_id") || "";
  const conversionId = sessionId || bookingId;

  function conversionStorageKey() {
    return `aic_booking_confirmed:${conversionId}`;
  }

  function wasConversionReported() {
    try {
      return window.localStorage.getItem(conversionStorageKey()) === "sent";
    } catch (_error) {
      return false;
    }
  }

  function markConversionReported() {
    try {
      window.localStorage.setItem(conversionStorageKey(), "sent");
    } catch (_error) {
      // Google also deduplicates the stable transaction_id when storage is unavailable.
    }
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function setState(kind, title, message) {
    pill.textContent = kind;
    heading.textContent = title;
    description.textContent = message;
  }

  function renderRows(booking) {
    const isPlan = Number(booking.offer && booking.offer.offerVersion) >= 2;
    const rows = [
      ["Appointment window", booking.slot && booking.slot.label],
      [isPlan ? "Plan fee" : "Reservation amount", booking.feeAmountFormatted],
      ["Prospect", booking.prospect && (booking.prospect.name || booking.prospect.emailMasked)],
      ["Company", booking.prospect && booking.prospect.company],
      isPlan
        ? ["Plan delivery", booking.delivery && booking.delivery.status]
        : ["Deposit credit", booking.depositCredit && booking.depositCredit.available ? "Available for future invoice credit" : "Created after payment confirmation"]
    ];

    meta.innerHTML = rows.map(([label, value]) => `
      <div class="state-row">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(value || "Pending")}</strong>
      </div>
    `).join("");
  }

  async function loadStatus() {
    if (!bookingId && !sessionId) {
      setState("Missing reference", "We could not find a booking reference.", "Return to the booking page and start the reservation again.");
      return;
    }

    try {
      const response = await fetch(`/api/book/status?booking_id=${encodeURIComponent(bookingId)}&session_id=${encodeURIComponent(sessionId)}`, {
        referrerPolicy: "no-referrer",
        headers: { accept: "application/json" }
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Booking status could not be loaded.");

      renderRows(payload.booking);

      switch (payload.confirmationState) {
        case "confirmed":
          if (Number(payload.booking.offer && payload.booking.offer.offerVersion) >= 2) {
            setState("Confirmed", "Your working session is confirmed.", "Payment is confirmed. After the completed session, your Workflow Map & First-Build Plan will be tracked against the delivery terms you accepted.");
          } else {
            setState("Confirmed", "Your appointment is reserved.", "Payment is confirmed, the calendar booking is being placed on AIssisted Consulting's schedule, and the booking record carries a one-time $225 deposit credit for future service.");
          }
          if (window.AicAdsTracking?.measurementDenied?.() === false && !wasConversionReported()) {
            window.AicAdsTracking.emit("aic_booking_confirmed", {
              channel: "booking",
              creative_angle: "paid_consult",
              confirmation_state: "confirmed",
              transaction_id: conversionId
            });
            markConversionReported();
          }
          return;
        case "awaiting_webhook":
          setState("Processing", "Payment received. Final confirmation is still syncing.", "Stripe has completed checkout, but the backend is still waiting for the webhook to mark the slot as confirmed.");
          window.setTimeout(loadStatus, 3000);
          return;
        case "expired":
          setState("Expired", "This reservation hold expired before final confirmation.", "No appointment window remains reserved. Return to booking to choose a new slot.");
          return;
        case "failed":
          setState("Payment failed", "The reservation did not complete.", "No booking was confirmed. Choose a new slot or try payment again from booking.");
          return;
        case "manual_review":
          setState("Manual review", "Payment succeeded, but the reservation needs a manual check.", "AIssisted Consulting has the payment record and will follow up directly.");
          return;
        default:
          setState("Processing", "Your reservation is still being finalized.", "If you just completed payment, stay on this page while the confirmation signal arrives.");
          window.setTimeout(loadStatus, 3000);
      }
    } catch (error) {
      setState("Status unavailable", "We could not load the reservation status.", `${error.message} If this persists, email pj@aissistedconsulting.com with your receipt and requested appointment window.`);
    }
  }

  loadStatus();
}());
