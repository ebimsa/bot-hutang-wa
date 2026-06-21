const { Client, LocalAuth } = require('whatsapp-web.js');
const fs = require('fs');

const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    }
});

client.on('qr', (qr) => {
    console.log('QR Code received. Please scan if not logged in.');
});

client.on('ready', async () => {
    console.log('Client is ready!');
    try {
        // Wait a few seconds for chats to sync
        await new Promise(resolve => setTimeout(resolve, 5000));
        await client.pupPage.screenshot({ path: 'whatsapp-ready.png' });
        console.log('Screenshot saved as whatsapp-ready.png');
    } catch (err) {
        console.error('Failed to take screenshot:', err);
    }
    await client.destroy();
    process.exit(0);
});

// If it doesn't get ready, take screenshot after 15 seconds
setTimeout(async () => {
    console.log('Timeout reached. Taking screenshot of current state...');
    try {
        if (client.pupPage) {
            await client.pupPage.screenshot({ path: 'whatsapp-timeout.png' });
            console.log('Screenshot saved as whatsapp-timeout.png');
        } else {
            console.log('client.pupPage is not initialized yet');
        }
    } catch (err) {
        console.error('Failed to take timeout screenshot:', err);
    }
    await client.destroy();
    process.exit(0);
}, 20000);

client.initialize();
