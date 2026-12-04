
const http = require("http");
const {
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual
} = require("crypto");
const { promisify } = require("util");
const { MongoClient, ObjectId } = require("mongodb");

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const scryptAsync = promisify(scrypt);

let reminders;
let users;
let sessions;

// Send JSON response
function sendResponse(res, statusCode, data, headers = {}) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "http://localhost:5173",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Credentials": "true",
    ...headers
  });

  res.end(JSON.stringify(data));
}

function getSessionToken(req) {
  const cookies = (req.headers.cookie || "").split(";");

  for (const cookie of cookies) {
    const [name, ...valueParts] = cookie.trim().split("=");
    if (name === "session") return valueParts.join("=");
  }

  return "";
}

function sessionCookie(token, maxAge) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `session=${token}; HttpOnly; SameSite=Lax; Path=/api; Max-Age=${maxAge}${secure}`;
}

function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

async function createSession(userId) {
  const token = randomBytes(32).toString("hex");
  await sessions.insertOne({
    tokenHash: hashSessionToken(token),
    userId,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS)
  });
  return token;
}

async function getAuthenticatedUser(req) {
  const token = getSessionToken(req);
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;

  const tokenHash = hashSessionToken(token);
  const session = await sessions.findOne({
    tokenHash,
    expiresAt: { $gt: new Date() }
  });

  if (!session) return null;

  const user = await users.findOne(
    { _id: session.userId },
    { projection: { email: 1 } }
  );

  return user ? { ...user, tokenHash } : null;
}

function publicUser(user) {
  return {
    id: user._id.toString(),
    email: user.email
  };
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scryptAsync(password, salt, 64);
  return `${salt}:${Buffer.from(hash).toString("hex")}`;
}

async function verifyPassword(password, passwordHash) {
  const [salt, expectedHex] = passwordHash.split(":");
  const expected = Buffer.from(expectedHex || "", "hex");
  if (!salt || expected.length !== 64) return false;

  const actual = Buffer.from(await scryptAsync(password, salt, expected.length));
  return timingSafeEqual(actual, expected);
}

function validCredentials(data) {
  return (
    data &&
    typeof data.email === "string" &&
    data.email.trim().length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()) &&
    typeof data.password === "string" &&
    data.password.length >= 8 &&
    data.password.length <= 128
  );
}

// Read request body
function getBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";

    req.on("data", chunk => {
      body += chunk;

      if (body.length > 100000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });

    req.on("error", reject);
  });
}

// Convert MongoDB document to JSON
function formatReminder(item) {
  return {
    ...item,
    _id: item._id.toString()
  };
}

// Validate reminder information
function validateReminder(data) {
  return (
    typeof data.medicineName === "string" &&
    data.medicineName.trim().length > 0 &&
    typeof data.time === "string" &&
    /^\d{2}:\d{2}$/.test(data.time) &&
    typeof data.startDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(data.startDate) &&
    (data.endDate === "" ||
      (typeof data.endDate === "string" &&
       /^\d{4}-\d{2}-\d{2}$/.test(data.endDate))) &&
    typeof data.active === "boolean" &&
    typeof data.instructions === "string"
  );
}

// Create HTTP server
const server = http.createServer(async (req, res) => {

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "http://localhost:5173",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Credentials": "true"
    });
    return res.end();
  }

  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const pathname = url.pathname;

    // Test API
    if (pathname === "/api/health" && req.method === "GET") {
      return sendResponse(res, 200, {
        message: "Medicine Reminder API is running"
      });
    }

    if (pathname === "/api/auth/signup" && req.method === "POST") {
      const data = await getBody(req);
      if (!validCredentials(data)) {
        return sendResponse(res, 400, {
          message: "Enter a valid email and a password of at least 8 characters"
        });
      }

      const email = data.email.trim().toLowerCase();
      const firstAccount = (await users.countDocuments()) === 0;
      const user = {
        email,
        passwordHash: await hashPassword(data.password),
        createdAt: new Date()
      };

      let result;
      try {
        result = await users.insertOne(user);
      } catch (error) {
        if (error.code === 11000) {
          return sendResponse(res, 409, {
            message: "An account with this email already exists"
          });
        }
        throw error;
      }

      const userId = result.insertedId;
      if (firstAccount) {
        await reminders.updateMany(
          { userId: { $exists: false } },
          { $set: { userId } }
        );
      }

      const token = await createSession(userId);
      return sendResponse(
        res,
        201,
        { user: publicUser({ ...user, _id: userId }) },
        { "Set-Cookie": sessionCookie(token, SESSION_TTL_MS / 1000) }
      );
    }

    if (pathname === "/api/auth/login" && req.method === "POST") {
      const data = await getBody(req);
      if (
        !data ||
        typeof data.email !== "string" ||
        typeof data.password !== "string"
      ) {
        return sendResponse(res, 400, {
          message: "Enter your email and password"
        });
      }

      const user = await users.findOne({
        email: data.email.trim().toLowerCase()
      });
      if (!user || !(await verifyPassword(data.password, user.passwordHash))) {
        return sendResponse(res, 401, {
          message: "Invalid email or password"
        });
      }

      const token = await createSession(user._id);
      return sendResponse(
        res,
        200,
        { user: publicUser(user) },
        { "Set-Cookie": sessionCookie(token, SESSION_TTL_MS / 1000) }
      );
    }

    if (pathname === "/api/auth/me" && req.method === "GET") {
      const user = await getAuthenticatedUser(req);
      if (!user) {
        return sendResponse(res, 401, { message: "Please sign in" });
      }
      return sendResponse(res, 200, { user: publicUser(user) });
    }

    if (pathname === "/api/auth/logout" && req.method === "POST") {
      const user = await getAuthenticatedUser(req);
      if (user) {
        await sessions.deleteOne({ tokenHash: user.tokenHash });
      }
      return sendResponse(
        res,
        200,
        { message: "Signed out successfully" },
        { "Set-Cookie": sessionCookie("", 0) }
      );
    }

    // GET ALL REMINDERS
    if (pathname === "/api/reminders" && req.method === "GET") {
      const user = await getAuthenticatedUser(req);
      if (!user) {
        return sendResponse(res, 401, { message: "Please sign in" });
      }

      const data = await reminders
        .find({ userId: user._id })
        .sort({ createdAt: -1 })
        .toArray();

      return sendResponse(
        res,
        200,
        data.map(formatReminder)
      );
    }

    // ADD NEW REMINDER
    if (pathname === "/api/reminders" && req.method === "POST") {
      const user = await getAuthenticatedUser(req);
      if (!user) {
        return sendResponse(res, 401, { message: "Please sign in" });
      }

      const data = await getBody(req);

      if (!validateReminder(data)) {
        return sendResponse(res, 400, {
          message: "Please enter valid reminder details"
        });
      }

      if (data.endDate && data.endDate < data.startDate) {
        return sendResponse(res, 400, {
          message: "End date cannot be before start date"
        });
      }

      const newReminder = {
        medicineName: data.medicineName.trim(),
        time: data.time,
        startDate: data.startDate,
        endDate: data.endDate,
        instructions: data.instructions.trim(),
        active: data.active,
        userId: user._id,
        createdAt: new Date()
      };

      const result = await reminders.insertOne(newReminder);

      return sendResponse(res, 201, {
        message: "Reminder added successfully",
        reminder: formatReminder({
          ...newReminder,
          _id: result.insertedId
        })
      });
    }

    // FIND REMINDER BY ID
    const match = pathname.match(/^\/api\/reminders\/([a-f0-9]{24})$/i);

    if (match) {
      const user = await getAuthenticatedUser(req);
      if (!user) {
        return sendResponse(res, 401, { message: "Please sign in" });
      }

      const id = new ObjectId(match[1]);

      // UPDATE REMINDER
      if (req.method === "PUT") {
        const data = await getBody(req);

        if (!validateReminder(data)) {
          return sendResponse(res, 400, {
            message: "Invalid reminder information"
          });
        }

        if (data.endDate && data.endDate < data.startDate) {
          return sendResponse(res, 400, {
            message: "End date cannot be before start date"
          });
        }

        const updated = await reminders.updateOne(
          { _id: id, userId: user._id },
          {
            $set: {
              medicineName: data.medicineName.trim(),
              time: data.time,
              startDate: data.startDate,
              endDate: data.endDate,
              instructions: data.instructions.trim(),
              active: data.active
            }
          }
        );

        if (!updated.matchedCount) {
          return sendResponse(res, 404, {
            message: "Reminder not found"
          });
        }

        return sendResponse(res, 200, {
          message: "Reminder updated successfully"
        });
      }

      // DELETE REMINDER
      if (req.method === "DELETE") {
        const result = await reminders.deleteOne({
          _id: id,
          userId: user._id
        });

        if (!result.deletedCount) {
          return sendResponse(res, 404, {
            message: "Reminder not found"
          });
        }

        return sendResponse(res, 200, {
          message: "Reminder deleted successfully"
        });
      }
    }

    return sendResponse(res, 404, {
      message: "API route not found"
    });

  } catch (error) {
    console.error(error);

    return sendResponse(res, 500, {
      message: "Server error"
    });
  }
});

// Connect MongoDB and start server
async function startServer() {
  try {
    if (!MONGODB_URI) {
      throw new Error("MONGODB_URI is missing in .env");
    }

    const client = new MongoClient(MONGODB_URI);
    await client.connect();

    const db = client.db("medicine_reminder");
    reminders = db.collection("reminders");
    users = db.collection("users");
    sessions = db.collection("sessions");

    await users.createIndex({ email: 1 }, { unique: true });
    await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

    console.log("MongoDB connected successfully");

    server.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });

  } catch (error) {
    console.error("Database connection failed:", error);
    process.exit(1);
  }
}

startServer();
