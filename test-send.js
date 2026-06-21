const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');

const client = new Client({
    authStrategy: new LocalAuth()
});

client.on('qr', (qr) => {
    qrcode.generate(qr, {small: true});
});

client.on('ready', async () => {
    console.log('Bot sudah aktif! Mencoba mengirim pesan tes...');
    
    try {
        const data = JSON.parse(fs.readFileSync('data.json', 'utf8'));

        for (const hutang of data) {
            const pesan = `[TES BOT] Halo ${hutang.nama}, pengingat hutang sebesar Rp${hutang.jumlah} sejak tanggal ${hutang.tanggal}.\nDikirim melalui chatbot.`;
            await client.sendMessage(`${hutang.nomor}@c.us`, pesan);
            console.log(`Pesan tes berhasil dikirim ke ${hutang.nama}`);
        }
    } catch (err) {
        console.error('Gagal mengirim pesan:', err);
    }
    
    console.log('Tes selesai. Menutup koneksi...');
    await client.destroy();
    process.exit(0);
});

client.initialize();
