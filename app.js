const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const session = require("express-session");
const path = require("path");

const app = express();

mongoose.connect("mongodb://localhost:27017/todoDB")
.then(() => console.log("MongoDB connected"))
.catch(err => console.log(err));

const User = require("./models/User");
const Task = require("./models/Task");

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(session({
    secret: "secretkey",
    resave: false,
    saveUninitialized: false
}));


function isAuthenticated(req, res, next) {
    if (!req.session.userId) {
        return res.redirect("/login");
    }
    next();
}


app.get("/register", (req, res) => {
    res.render("register");
});

app.post("/register", async (req, res) => {
    const { username, password, role } = req.body;

    const exist = await User.findOne({ username });
    if (exist) return res.send("Username đã tồn tại");

    const hashed = await bcrypt.hash(password, 10);

    await User.create({
        username,
        password: hashed,
        role
    });

    res.redirect("/login");
});


app.get("/login", (req, res) => {
    res.render("login");
});

app.post("/login", async (req, res) => {
    const { username, password } = req.body;

    const user = await User.findOne({ username });
    if (!user) return res.send("Sai username");

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.send("Sai password");

    req.session.userId = user._id;
    req.session.role = user.role;

    res.redirect("/");
});


app.get("/logout", (req, res) => {
    req.session.destroy();
    res.redirect("/login");
});


app.get("/", isAuthenticated, async (req, res) => {

    const tasks = await Task.find()
        .populate("user")
        .populate("assignedTo")
        .populate("completedBy");

    const users = await User.find({ role: "normal" });

    res.render("index", {
        tasks,
        users,
        role: req.session.role,
        userId: req.session.userId
    });
});


app.post("/add-task", isAuthenticated, async (req, res) => {

    if (req.session.role !== "admin")
        return res.send("Chỉ admin được tạo task");

    const { title, assignedTo } = req.body;

    await Task.create({
        title,
        user: req.session.userId,
        assignedTo: assignedTo || []
    });

    res.redirect("/");
});


app.post("/complete/:id", isAuthenticated, async (req, res) => {

    const task = await Task.findById(req.params.id);

    if (!task.assignedTo.includes(req.session.userId))
        return res.send("Bạn không được giao task này");

    if (!task.completedBy.includes(req.session.userId))
        task.completedBy.push(req.session.userId);

    if (task.completedBy.length === task.assignedTo.length) {
        task.completed = true;
        task.completedAt = new Date();
    }

    await task.save();
    res.redirect("/");
});


app.post("/delete/:id", isAuthenticated, async (req, res) => {
    await Task.findByIdAndDelete(req.params.id);
    res.redirect("/");
});
//Lấy toàn bộ ds công việc
app.get("/tasks", async (req, res) => {
    try {
        const tasks = await Task.find()
            .populate("user")
            .populate("assignedTo");

        res.json(tasks);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
//lấy công việc theo tên user
app.get("/tasks/user/:username", async (req, res) => {
    try {
        const user = await User.findOne({
            username: req.params.username
        });

        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        const tasks = await Task.find({
            $or: [
                { user: user._id },                 // Người tạo
                { assignedTo: user._id }            // Người được giao
            ]
        })
        .populate("user")
        .populate("assignedTo");

        res.json(tasks);

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
//lấy công việc trong ngày hiện tại
app.get("/tasks/today", async (req, res) => {
    try {
        const start = new Date();
        start.setHours(0, 0, 0, 0);

        const end = new Date();
        end.setHours(23, 59, 59, 999);

        const tasks = await Task.find({
            createdAt: { $gte: start, $lte: end }
        }).populate("user");

        res.json(tasks);

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
//lấy công việc chưa hoàn thành
app.get("/tasks/uncompleted", async (req, res) => {
    try {
        const tasks = await Task.find({
            completed: false
        }).populate("user");

        res.json(tasks);

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
//lấy công việc của user có họ Nguyễn
app.get("/tasks/nguyen", async (req, res) => {
    try {
        const users = await User.find({
            username: { $regex: "^Nguyễn", $options: "i" }
        });

        const userIds = users.map(u => u._id);

        const tasks = await Task.find({
            $or: [
                { user: { $in: userIds } },           // Người tạo là Nguyễn
                { assignedTo: { $in: userIds } }      // Hoặc được giao cho Nguyễn
            ]
        }).populate("user").populate("assignedTo");

        res.json(tasks);

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.listen(3000, () => {
    console.log("Server chạy ở http://localhost:3000");
});