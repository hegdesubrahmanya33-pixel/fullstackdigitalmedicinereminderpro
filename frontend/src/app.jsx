
import React, { useState, useEffect } from "react";

const API = "/api/reminders";
const AUTH_API = "/api/auth";

const emptyForm = {
  medicineName: "",
  time: "",
  startDate: new Date().toLocaleDateString("en-CA"),
  endDate: "",
  instructions: "",
  active: true
};

function AuthPage({ onAuthenticate }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch(`${AUTH_API}/${mode === "login" ? "login" : "signup"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not authenticate");
      }

      onAuthenticate(data.user);
    } catch (requestError) {
      setError(requestError.message || "Could not reach the server");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <span className="auth-icon" aria-hidden="true">💊</span>
          <h1>MediReminder</h1>
          <p>Your personal reminder dashboard</p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Account access">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            className={mode === "login" ? "selected" : ""}
            onClick={() => {
              setMode("login");
              setError("");
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            className={mode === "signup" ? "selected" : ""}
            onClick={() => {
              setMode("signup");
              setError("");
            }}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={event => setForm({ ...form, email: event.target.value })}
            placeholder="you@example.com"
            required
          />

          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            minLength={mode === "signup" ? 8 : undefined}
            maxLength={128}
            value={form.password}
            onChange={event => setForm({ ...form, password: event.target.value })}
            placeholder={mode === "signup" ? "At least 8 characters" : "Enter your password"}
            required
          />

          {error && <p className="auth-error" role="alert">{error}</p>}

          <button className="submit-btn" type="submit" disabled={loading}>
            {loading
              ? "Please wait..."
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>

        <p className="auth-note">
          {mode === "signup"
            ? "Your reminders are private to your account."
            : "Sign in to manage your medicine reminders."}
        </p>
      </section>
    </main>
  );
}

function App() {
  const [reminders, setReminders] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [message, setMessage] = useState("");
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [permission, setPermission] = useState(
    typeof Notification !== "undefined"
      ? Notification.permission
      : "unsupported"
  );

  useEffect(() => {
    let active = true;

    async function checkSession() {
      try {
        const response = await fetch(`${AUTH_API}/me`);
        if (response.ok) {
          const data = await response.json();
          if (active) setUser(data.user);
        }
      } catch {
        if (active) setMessage("Could not connect to the server.");
      } finally {
        if (active) setAuthChecking(false);
      }
    }

    checkSession();
    return () => {
      active = false;
    };
  }, []);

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
    if (user) {
      loadReminders();
    } else {
      setReminders([]);
    }
  }, [user]);

  async function handleLogout() {
    try {
      const response = await fetch(`${AUTH_API}/logout`, { method: "POST" });
      if (!response.ok) throw new Error("Could not sign out");
      setUser(null);
      setReminders([]);
      setEditId(null);
      setForm(emptyForm);
      setMessage("");
    } catch (error) {
      setMessage(error.message);
    }
  }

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

  if (authChecking) {
    return (
      <main className="auth-page">
        <p className="auth-loading">Loading your account...</p>
      </main>
    );
  }

  if (!user) {
    return <AuthPage onAuthenticate={setUser} />;
  }

  return (
    <div className="app">

      <header className="header">
        <div>
          <h1>💊 MediReminder</h1>
          <p>Your personal reminder dashboard</p>
        </div>

        <div className="account-actions">
          <span className="account-email">{user.email}</span>
          <button className="logout-btn" onClick={handleLogout}>
            Sign out
          </button>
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
          <p>Manage your reminders in one place.</p>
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
