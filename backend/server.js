const express = require('express');
const cors = require('cors');
const { Kafka } = require('kafkajs');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// --- MOCK DATABASE ---
const players = {
    "player_1": { score: 0, currentLevel: 1, level2_hits: 0 }
};
const ordersDB = {}; // Will track our async orders

// --- KAFKA SETUP ---
const kafka = new Kafka({
    clientId: 'flowops-game-engine',
    brokers: ['localhost:9092'] // Connects to the Kafka container we just spun up
});

const producer = kafka.producer();
const consumer = kafka.consumer({ groupId: 'flowops-worker-group' });

// Function to start the Kafka background worker
async function startWorker() {
    await consumer.connect();
    await consumer.subscribe({ topic: 'level3-orders', fromBeginning: true });

    await consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
            const orderId = message.value.toString();
            console.log(`⚙️  [WORKER] Picked up order ${orderId} from Kafka. Processing...`);

            // Simulate heavy processing (Wait 10 seconds)
            await new Promise(resolve => setTimeout(resolve, 10000));

            // Mark the order as complete
            ordersDB[orderId] = "COMPLETED";
            console.log(`✅ [WORKER] Order ${orderId} processing finished!`);
        },
    });
}

// Connect Producer and Consumer on startup
async function initKafka() {
    try {
        await producer.connect();
        console.log('📡 Kafka Producer Connected.');
        await startWorker();
        console.log('👷 Kafka Background Worker Started.');
    } catch (error) {
        console.error('❌ Kafka Connection Error:', error);
    }
}
initKafka();

// --- LEVEL 1 & 2 (Kept intact) ---
app.get('/health', (req, res) => res.status(200).json({ status: 'healthy' }));

app.get('/api/challenges/level1', (req, res) => {
    if (req.headers['x-flowops-agent'] !== 'active') return res.status(403).json({ error: "Invalid Header" });
    res.status(200).json({ success: true, level: 1, unlock_code: "FWD-LVL2-AUTH" });
});

app.get('/api/challenges/level2', (req, res) => {
    players["player_1"].level2_hits += 1;
    if (players["player_1"].level2_hits >= 4) {
        return res.status(200).json({ success: true, level: 2, unlock_code: "FWD-LVL3-CHAOS" });
    }
    res.status(200).json({ success: false, hits: players["player_1"].level2_hits });
});

// --- LEVEL 3: THE ASYNC ORDER ---

// 1. The Trigger Endpoint
app.post('/api/challenges/level3/order', async (req, res) => {
    // Generate a random ID
    const orderId = "ORD-" + Math.floor(Math.random() * 10000);

    // Save to DB as pending
    ordersDB[orderId] = "PENDING";

    // Throw it into the Kafka stream
    await producer.send({
        topic: 'level3-orders',
        messages: [{ value: orderId }],
    });

    // Return 202 Accepted immediately. Do not wait for the worker!
    res.status(202).json({
        success: true,
        message: "Order received and queued for processing.",
        orderId: orderId,
        status_url: `/api/challenges/level3/status/${orderId}`
    });
});

// 2. The Polling Endpoint
app.get('/api/challenges/level3/status/:orderId', (req, res) => {
    const orderId = req.params.orderId;
    const status = ordersDB[orderId];

    if (!status) {
        return res.status(404).json({ error: "Order not found" });
    }

    if (status === "PENDING") {
        return res.status(200).json({ status: "PENDING", message: "Worker is still crunching the numbers... check back soon." });
    }

    if (status === "COMPLETED") {
        return res.status(200).json({
            success: true,
            level: 3,
            status: "COMPLETED",
            message: "Level 3 Complete. You have mastered eventual consistency!",
            unlock_code: "FWD-LVL4-OBSERVE"
        });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 FlowOps Game Engine running on http://localhost:${PORT}`));