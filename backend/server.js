
const http = require("http");
const { MongoClient, ObjectId } = require("mongodb");

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI;

let reminders;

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

    // GET ALL REMINDERS
    if (pathname === "/api/reminders" && req.method === "GET") {
      const data = await reminders
        .find({})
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
          { _id: id },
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
          _id: id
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
