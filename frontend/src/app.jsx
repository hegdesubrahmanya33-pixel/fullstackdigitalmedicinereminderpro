
import React, { useState, useEffect } from "react";

const API = "/api/reminders";

const emptyForm = {
  medicineName: "",
  time: "",
  startDate: new Date().toLocaleDateString("en-CA"),
  endDate: "",
  instructions: "",
  active: true
};

function App() {
  const [reminders, setReminders] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [message, setMessage] = useState("");
  const [permission, setPermission] = useState(
    typeof Notification !== "undefined"
      ? Notification.permission
      : "unsupported"
  );

  // Load reminders from MongoDB
  async function loadReminders() {
    try {
      const response = await fetch(API);

      if (!response.ok) {
        throw new Error("Could not load reminders");
      }

      const data = await response.json();
      setReminders(data);
    } catch (error) {
      setMessage(error.message || "Backend connection failed. Check your server.");
    }
  }

  useEffect(() => {
    loadReminders();
  }, []);

  // Handle form changes
  function handleChange(e) {
    const { name, value } = e.target;

    setForm({
      ...form,
      [name]: value
    });
  }

  // Add or update reminder
  async function handleSubmit(e) {
    e.preventDefault();

    if (
      form.endDate &&
      form.endDate < form.startDate
    ) {
      setMessage("End date cannot be before start date.");
      return;
    }

    try {
      const url = editId ? `${API}/${editId}` : API;

      const response = await fetch(url, {
        method: editId ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(form)
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Operation failed");
      }

      setMessage(
        editId
          ? "Reminder updated successfully!"
          : "Reminder added successfully!"
      );

      setForm(emptyForm);
      setEditId(null);

      await loadReminders();

    } catch (error) {
      setMessage(error.message);
    }
  }

  // Edit reminder
  function handleEdit(item) {
    setForm({
      medicineName: item.medicineName,
      time: item.time,
      startDate: item.startDate,
      endDate: item.endDate,
      instructions: item.instructions,
      active: item.active
    });

    setEditId(item._id);

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }

  // Delete reminder
  async function handleDelete(id) {
    if (!window.confirm("Delete this reminder?")) return;

    try {
      const response = await fetch(`${API}/${id}`, {
        method: "DELETE"
      });

      if (!response.ok) {
        throw new Error("Could not delete reminder");
      }

      setMessage("Reminder deleted successfully!");
      await loadReminders();

    } catch (error) {
      setMessage(error.message);
    }
  }

  // Activate or deactivate
  async function toggleReminder(item) {
    try {
      const updated = {
        medicineName: item.medicineName,
        time: item.time,
        startDate: item.startDate,
        endDate: item.endDate,
        instructions: item.instructions,
        active: !item.active
      };

      const response = await fetch(`${API}/${item._id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(updated)
      });

      if (!response.ok) {
        throw new Error("Could not update reminder");
      }

      await loadReminders();

    } catch (error) {
      setMessage(error.message);
    }
  }

  // Request browser notification permission
  async function enableNotifications() {
    if (!("Notification" in window)) {
      setMessage("Notifications are not supported in this browser.");
      return;
    }

    const result = await Notification.requestPermission();
    setPermission(result);

    if (result === "granted") {
      setMessage("Browser notifications enabled!");
    }
  }

  // Check reminder times every 15 seconds
  useEffect(() => {
    if (permission !== "granted") return;

    function checkReminders() {
      const now = new Date();

      const today = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0"),
        String(now.getDate()).padStart(2, "0")
      ].join("-");

      const currentTime = [
        String(now.getHours()).padStart(2, "0"),
        String(now.getMinutes()).padStart(2, "0")
      ].join(":");

      reminders.forEach(item => {
        const withinDates =
          today >= item.startDate &&
          (!item.endDate || today <= item.endDate);

        if (
          item.active &&
          withinDates &&
          item.time === currentTime
        ) {
          const key = `medicine-${item._id}-${today}`;

          if (!localStorage.getItem(key)) {
            new Notification("Medicine Reminder", {
              body: `Reminder: ${item.medicineName}`,
              tag: key
            });

            localStorage.setItem(key, "sent");
          }
        }
      });
    }

    checkReminders();

    const timer = setInterval(checkReminders, 15000);

    return () => clearInterval(timer);

  }, [reminders, permission]);

  const activeCount = reminders.filter(
    item => item.active
  ).length;

  return (
    <div className="app">

      <header className="header">
        <div>
          <h1>💊 MediReminder</h1>
          <p>Your shared reminder dashboard</p>
        </div>

        <div className="account-actions">
          <button
            className="notification-btn"
            onClick={enableNotifications}
          >
            🔔 Enable Notifications
          </button>
        </div>
      </header>

      <main className="container">

        <section className="welcome">
          <h2>Welcome to MediReminder!</h2>
          <p>Manage reminders shared with everyone using this app.</p>
        </section>

        <section className="stats">

          <div className="stat-card">
            <h3>{reminders.length}</h3>
            <p>Total Reminders</p>
          </div>

          <div className="stat-card">
            <h3>{activeCount}</h3>
            <p>Active Reminders</p>
          </div>

          <div className="stat-card">
            <h3>{reminders.length - activeCount}</h3>
            <p>Inactive Reminders</p>
          </div>

        </section>

        {message && (
          <div className="message">
            {message}
            <button onClick={() => setMessage("")}>×</button>
          </div>
        )}

        <section className="form-section">

          <h2>
            {editId ? "✏️ Edit Reminder" : "➕ Add New Reminder"}
          </h2>

          <form onSubmit={handleSubmit}>

            <label>Medicine Name</label>
            <input
              type="text"
              name="medicineName"
              placeholder="Enter medicine name"
              value={form.medicineName}
              onChange={handleChange}
              required
            />

            <label>Reminder Time</label>
            <input
              type="time"
              name="time"
              value={form.time}
              onChange={handleChange}
              required
            />

            <div className="date-row">
              <div>
                <label>Start Date</label>
                <input
                  type="date"
                  name="startDate"
                  value={form.startDate}
                  onChange={handleChange}
                  required
                />
              </div>

              <div>
                <label>End Date (Optional)</label>
                <input
                  type="date"
                  name="endDate"
                  value={form.endDate}
                  onChange={handleChange}
                />
              </div>
            </div>

            <label>Personal Instructions (Optional)</label>
            <textarea
              name="instructions"
              placeholder="Enter your prescribed instructions"
              value={form.instructions}
              onChange={handleChange}
            />

            <button className="submit-btn" type="submit">
              {editId ? "Update Reminder" : "Add Reminder"}
            </button>

            {editId && (
              <button
                type="button"
                className="cancel-btn"
                onClick={() => {
                  setEditId(null);
                  setForm(emptyForm);
                }}
              >
                Cancel Editing
              </button>
            )}

          </form>
        </section>

        <section className="reminders-section">

          <h2>📅 My Reminders</h2>

          {reminders.length === 0 ? (
            <p className="empty">
              No reminders added yet.
            </p>
          ) : (

            <div className="reminder-grid">

              {reminders.map(item => (

                <div className="reminder-card" key={item._id}>

                  <div className="card-top">
                    <h3>💊 {item.medicineName}</h3>

                    <span className={item.active ? "active" : "inactive"}>
                      {item.active ? "Active" : "Inactive"}
                    </span>
                  </div>

                  <p>🕒 Time: {item.time}</p>
                  <p>📆 Start: {item.startDate}</p>

                  <p>
                    📆 End: {item.endDate || "Not specified"}
                  </p>

                  {item.instructions && (
                    <p>📝 {item.instructions}</p>
                  )}

                  <div className="actions">

                    <button onClick={() => handleEdit(item)}>
                      Edit
                    </button>

                    <button onClick={() => toggleReminder(item)}>
                      {item.active ? "Deactivate" : "Activate"}
                    </button>

                    <button
                      className="delete-btn"
                      onClick={() => handleDelete(item._id)}
                    >
                      Delete
                    </button>

                  </div>

                </div>

              ))}

            </div>
          )}

        </section>

        <footer>
          <p>Digital Medicine Reminder System | BCA Mini Project</p>
          <p>Reminder notifications work while this website is open.</p>
        </footer>

      </main>
    </div>
  );
}

export default App;
