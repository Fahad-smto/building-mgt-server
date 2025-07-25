const express = require("express");
const { ObjectId } = require("mongodb");

const { MongoClient, ServerApiVersion } = require("mongodb");
require("dotenv").config();
const Stripe = require('stripe');
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
const app = express();
const cors = require("cors");

app.use(cors({
  origin: "http://localhost:5173", // your frontend URL
  credentials: true, // allow cookies and headers
}));




app.use(express.json());

const port = process.env.PORT || 5000;


// Root route
app.get("/", (req, res) => {
  res.send("Building Management Server is running");
});

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.ep2308b.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create MongoClient with Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    await client.connect();

    const apartmentCollection = client.db("towerTrackDB").collection("apartments");
    const agreementCollection = client.db("towerTrackDB").collection("agreements");
    const announcementsCollection = client.db("towerTrackDB").collection('announcements')
    const usersCollection = client.db('towerTrackDB').collection('user')
    const couponCollection = client.db('towerTrackDB').collection('coupon')
    const paymentCollection = client.db('towerTrackDB').collection('payment')


    // Insert apartment (use only for development/testing)
    app.post("/apartments", async (req, res) => {
      try {
        const apartment = req.body;
        const result = await apartmentCollection.insertOne(apartment);
        res.send(result);
      } catch (error) {
        console.error("Error inserting apartment:", error);
        res.status(500).send({ error: "Failed to insert apartment" });
      }
    });

    // make announcement

    app.post("/announcements", async (req, res) => {
      const { title, message, date } = req.body;

      if (!title || !message) {
        return res.status(400).send({ error: "Title and message are required" });
      }

      const announcement = { title, message, date: new Date(date) };

      try {
        const result = await announcementsCollection.insertOne(announcement);
        res.send(result); // res.data.insertedId will exist in frontend
      } catch (error) {
        res.status(500).send({ error: "Failed to create announcement" });
      }
    });


    // get announcement

    app.get("/announcements", async (req, res) => {
      try {
        const announcements = await announcementsCollection
          .find()
          .sort({ date: -1 }) // Sort by newest first
          .toArray();

        res.send(announcements);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch announcements" });
      }
    });




    app.get("/agreements/:email", async (req, res) => {
      const email = req.params.email;
      const result = await agreementCollection.findOne({ email });
      res.send(result || {});
    });


    // Handle agreement post
    app.post("/agreements", async (req, res) => {
      try {
        const newAgreement = req.body;

        const userEmail = newAgreement.email;

        // Check if user already applied
        const existing = await agreementCollection.findOne({ email: userEmail });

        if (existing) {
          return res.status(400).send({ message: "User already applied for an apartment." });
        }

        // Add default status
        newAgreement.status = "pending";

        const result = await agreementCollection.insertOne(newAgreement);
        res.send(result);
      } catch (error) {
        console.error("Agreement error:", error);
        res.status(500).send({ error: "Failed to submit agreement" });
      }
    });



    // GET all pending agreements
    app.get("/agreements", async (req, res) => {
      const status = req.query.status || "pending";
      const result = await agreementCollection.find({ status }).toArray();
      res.send(result);
    });



    // PATCH agreement status 
    app.patch("/agreements/updateStatus/:email", async (req, res) => {
      const email = req.params.email;
      const { status } = req.body;

      const result = await agreementCollection.updateOne(
        { email },
        { $set: { status } }
      );

      res.send(result);
    });



    // Add user with role: member
    app.post("/users", async (req, res) => {
      const userData = req.body;

      try {
        const existingUser = await usersCollection.findOne({ email: userData.email });

        if (existingUser) {
          return res.status(409).send({ message: "User already exists" });
        }

        const result = await usersCollection.insertOne(userData);
        res.send(result);
      } catch (error) {
        console.error("Error adding user:", error);
        res.status(500).send({ error: "Failed to add user" });
      }
    });


    //  Get all users with role=member
    app.get("/users", async (req, res) => {
      const role = req.query.role;
      const filter = role ? { role } : {};
      try {
        const result = await usersCollection.find(filter).toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch users" });
      }
    });

    //  Update user role
    app.patch("/users/updateRole/:email", async (req, res) => {
      const email = req.params.email;
      const { role } = req.body;

      try {
        const result = await usersCollection.updateOne(
          { email },
          { $set: { role } }
        );
        res.send(result);
      } catch (error) {
        res.status(500).send({ error: "Failed to update role" });
      }
    });

    // --------------------------------

    // agreementRequest api

    app.get('/users/agreements/:email', async (req, res) => {
      const email = req.params.email;
      try {
        const user = await usersCollection.find({ email }).toArray();

        if (!user) {
          return res.status(404).json({ message: 'User not found' });
        }

        res.send(user);
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error' });
      }


    });


    // Assuming Express app and MongoDB client already configured
    app.get('/users/:email/role', async (req, res) => {
      const email = req.params.email;
      try {
        const user = await client.db('towerTrackDB').collection('user').findOne({ email });

        if (!user) {
          return res.status(404).json({ message: 'User not found' });
        }

        res.json({ role: user.role || 'user' });
      } catch (error) {
        console.error("Failed to fetch user role:", error);
        res.status(500).json({ message: 'Internal server error' });
      }
    });




    // make Payment

    app.post("/create-payment-intent", async (req, res) => {
      const { amount } = req.body;

      const paymentIntent = await stripe.paymentIntents.create({
        amount: amount * 100, // convert to cents
        currency: "usd", // or "bdt" if supported
        payment_method_types: ["card"],
      });

      res.send({ clientSecret: paymentIntent.client_secret });
    });






    // app.get('/users/payment/:email', async (req, res) => {
    //   const email = req.params.email;
    //   try {
    //     const user = await usersCollection.find({ email }).toArray();

    //     if (!user) {
    //       return res.status(404).json({ message: 'User not found' });
    //     }

    //     res.send(user);
    //   } catch (err) {
    //     console.error(err);
    //     res.status(500).json({ message: 'Server error' });
    //   }
    // });



    // makeAdmin

    app.get("/users/search", async (req, res) => {
      const keyword = req.query.keyword || req.query.email;
      if (!keyword) return res.json([]);

      try {
        const regex = new RegExp(keyword, "i");

        const users = await usersCollection
          .find({
            $or: [
              { name: { $regex: regex } },
              { email: { $regex: regex } },
            ],
          })
          .project({ name: 1, email: 1, role: 1 })
          .toArray();

        res.json(users);
      } catch (error) {
        console.error("Search error:", error);
        res.status(500).json({ message: "Server error" });
      }
    });



    // api fetch role by email

    // server/routes/user.routes.js or similar

    // app.get('/users/role', async (req, res) => {
    //   const email = req.query.email;

    //   if (!email) {
    //     return res.status(400).json({ message: "Email query param is required" });
    //   }

    //   try {
    //     const user = await usersCollection.findOne({ email: email });

    //     if (!user) {
    //       return res.status(404).json({ message: "User not found" });
    //     }

    //     res.send({ role: user.role || "user" }); // default role if undefined
    //   } catch (error) {
    //     res.status(500).json({ message: "Failed to get user role" });
    //   }
    // });




    // PATCH /users/role/:email
    app.patch("/users/role/:email", async (req, res) => {
      const { email } = req.params;
      const { role } = req.body;

      try {
        const result = await usersCollection.updateOne(
          { email },
          { $set: { role } }
        );

        if (result.modifiedCount > 0) {
          res.json({ success: true });
        } else {
          res.status(404).json({ error: "User not found or role unchanged" });
        }
      } catch (error) {
        res.status(500).json({ error: "Failed to update user role" });
      }
    });




    // make payment

    // ✅ GET user info by email (used in useQuery)
    app.get('/users/:email', async (req, res) => {
      const email = req.params.email;
      const user = await usersCollection.findOne({ email });

      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      res.send(user); // Includes role, rent, apartmentNo, floor, block, etc.
    });




    // app.get("/coupons", async (req, res) => {
    //   const code = req.query.code;
    //   const coupon = await couponCollection.findOne({ code });
    //   res.send(coupon);
    // });



    // ✅ Get all coupons
    app.get("/coupons", async (req, res) => {
      try {
        const coupons = await couponCollection.find().toArray();
        res.send(coupons); // MUST return raw array, not { coupons: [...] }
      } catch (error) {
        res.status(500).send({ message: "Failed to fetch coupons" });
      }
    });

    // ✅ Add a new coupon
    app.post("/coupons", async (req, res) => {
      try {
        const { code, discount } = req.body;
        if (!code || !discount) {
          return res.status(400).send({ message: "Code and discount are required" });
        }

        const result = await couponCollection.insertOne({ code, discount: parseInt(discount) });
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to add coupon" });
      }
    });


    // ✅ Delete a coupon by ID
    app.delete("/coupons/:id", async (req, res) => {
      try {
        const id = req.params.id;
        const result = await couponCollection.deleteOne({ _id: new ObjectId(id) });
        if (result.deletedCount === 1) {
          res.send({ success: true });
        } else {
          res.status(404).send({ message: "Coupon not found" });
        }
      } catch (error) {
        console.error("Error deleting coupon:", error);
        res.status(500).send({ message: "Internal Server Error" });
      }
    });




    app.post("/payments", async (req, res) => {
      const payment = req.body;
      const result = await paymentCollection.insertOne(payment);
      res.send(result);
    });


    // app.get("/payments/:email", async (req, res) => {
    //   const email = req.params.email;

    //   try {
    //     const result = await paymentsCollection
    //       .find({ email })
    //       .sort({ date: -1 })
    //       .toArray();

    //     res.send(result);
    //   } catch (error) {
    //     console.error("Fetch payments failed:", error);
    //     res.status(500).send({ error: "Could not fetch payments." });
    //   }
    // });


    app.get("/payments", async (req, res) => {
      try {
        const email = req.query.email;
        if (!email) return res.status(400).send({ error: "Email is required" });

        const payments = await paymentCollection
          .find({ email })
          .sort({ date: -1 })
          .toArray();

        res.send(payments);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch payment history" });
      }
    });



    // -------------------------------------


    // Get apartments with pagination & rent filter
    app.get("/apartments", async (req, res) => {
      try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 6;
        const skip = (page - 1) * limit;

        const minRent = parseInt(req.query.minRent) || 0;
        const maxRent = parseInt(req.query.maxRent) || Infinity;

        const filter = {
          rent: { $gte: minRent, $lte: maxRent },
        };

        const apartments = await apartmentCollection
          .find(filter)
          .skip(skip)
          .limit(limit)
          .toArray();

        const total = await apartmentCollection.countDocuments(filter);
        console.log(total);

        res.send({ apartments, total });
      } catch (error) {
        console.error("Fetch error:", error);
        res.status(500).send({ error: "Failed to fetch apartments" });
      }
    });

    // Ping MongoDB to confirm connection
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. Successfully connected to MongoDB!");
  } finally {
    // Optional: close client if needed
    // await client.close();
  }
}

run().catch(console.dir);

// Start the server
app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
