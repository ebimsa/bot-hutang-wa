const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const cron = require('node-cron');
const fs = require('fs');

const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        headless: true,
        executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas'
        ]
    }
});

client.on('qr', (qr) => {
    qrcode.generate(qr, {small: true});
});

client.on('ready', () => {
    console.log('Bot sudah aktif!');
    console.log('Anda bisa memicu pengiriman manual dengan cara:');
    console.log('1. Mengirim pesan "!kirim" melalui WhatsApp.');
    console.log('2. Mengetik "kirim" di terminal ini lalu tekan Enter.');
});

// Fungsi pembantu untuk memparsing format tanggal "DD-MM-YYYY HH:mm" (atau tanpa jam) ke objek Date
function parseDateString(dateStr) {
    try {
        let [datePart, timePart] = dateStr.trim().split(/\s+/);
        if (!timePart) {
            timePart = '10:00'; // Default jam pengiriman adalah 10:00 pagi jika tidak ditulis
        }
        const [day, month, year] = datePart.split('-');
        const [hour, minute] = timePart.split(':');
        return new Date(
            parseInt(year, 10),
            parseInt(month, 10) - 1,
            parseInt(day, 10),
            parseInt(hour, 10),
            parseInt(minute, 10)
        );
    } catch (e) {
        return new Date(0); // return epoch on invalid format
    }
}

const NAMA_BULAN = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

// Mengonversi objek Date atau string tanggal "DD-MM-YYYY [HH:mm]" menjadi format nama bulan Indonesia
function formatIndonesianDate(dateInput, includeTime = true) {
    try {
        let dateObj;
        if (dateInput instanceof Date) {
            dateObj = dateInput;
        } else {
            dateObj = parseDateString(dateInput);
        }
        
        if (dateObj.getTime() === 0) return dateInput;

        const d = String(dateObj.getDate()).padStart(2, '0');
        const m = NAMA_BULAN[dateObj.getMonth()];
        const y = dateObj.getFullYear();
        
        if (includeTime) {
            const hh = String(dateObj.getHours()).padStart(2, '0');
            const mm = String(dateObj.getMinutes()).padStart(2, '0');
            return `${d} ${m} ${y} ${hh}:${mm}`;
        }
        return `${d} ${m} ${y}`;
    } catch (e) {
        return dateInput;
    }
}

// Fungsi pembantu untuk memproses penjadwalan setiap menit
async function prosesPenjadwalan() {
    try {
        const data = JSON.parse(fs.readFileSync('data.json', 'utf8'));
        let adaPerubahan = false;

        const now = new Date();
        const hariSekarang = now.getDay(); // 0 = Minggu, 5 = Jumat
        const jamSekarang = now.getHours();
        const menitSekarang = now.getMinutes();

        for (const hutang of data) {
            if (hutang.rutin === false) {
                // Jadwal Spesifik
                const jadwalDate = parseDateString(hutang.jadwal);
                if (hutang.status === 'pending' && now >= jadwalDate) {
                    const formatTanggalMasehi = formatIndonesianDate(jadwalDate, false);
                    const formatJumlahRupiah = parseInt(hutang.jumlah, 10).toLocaleString('id-ID');
                    const pesan = `Halo ${hutang.nama}, pengingat hutang sebesar Rp${formatJumlahRupiah} sejak tanggal ${formatTanggalMasehi}. Mohon segera diselesaikan ya. Terima kasih!\nDikirim melalui chatbot.`;
                    try {
                        const targetJid = hutang.nomor.includes('@') ? hutang.nomor : `${hutang.nomor}@c.us`;
                        await client.sendMessage(targetJid, pesan);
                        console.log(`[Jadwal Spesifik] Pesan terkirim ke ${hutang.nama} (${hutang.nomor.split('@')[0]})`);
                        hutang.status = 'sukses';
                        
                        const y = now.getFullYear();
                        const m = String(now.getMonth() + 1).padStart(2, '0');
                        const d = String(now.getDate()).padStart(2, '0');
                        const hh = String(now.getHours()).padStart(2, '0');
                        const mm = String(now.getMinutes()).padStart(2, '0');
                        hutang.waktu_terkirim = `${d}-${m}-${y} ${hh}:${mm}`;
                        
                        adaPerubahan = true;
                    } catch (err) {
                        console.error(`[Jadwal Spesifik] Gagal mengirim ke ${hutang.nama} (${hutang.nomor.split('@')[0]}):`, err);
                    }
                }
            } else if (hutang.rutin === true) {
                // Jadwal Rutin
                // Contoh: mingguan setiap Jumat jam 15:00
                if (hutang.jadwal === 'mingguan') {
                    if (hariSekarang === 5 && jamSekarang === 15 && menitSekarang === 0) {
                        const pesan = `Halo ${hutang.nama}, pengingat rutin mingguan hutang sebesar Rp${hutang.jumlah}. Mohon segera diselesaikan ya. Terima kasih!\nDikirim melalui chatbot.`;
                        try {
                            const targetJid = hutang.nomor.includes('@') ? hutang.nomor : `${hutang.nomor}@c.us`;
                            await client.sendMessage(targetJid, pesan);
                            console.log(`[Jadwal Rutin Mingguan] Pesan terkirim ke ${hutang.nama} (${hutang.nomor.split('@')[0]})`);
                        } catch (err) {
                            console.error(`[Jadwal Rutin Mingguan] Gagal mengirim ke ${hutang.nama} (${hutang.nomor.split('@')[0]}):`, err);
                        }
                    }
                }
            }
        }

        if (adaPerubahan) {
            fs.writeFileSync('data.json', JSON.stringify(data, null, 4), 'utf8');
        }
    } catch (error) {
        console.error('Gagal membaca data atau memproses penjadwalan:', error);
    }
}

// Fungsi pembantu untuk mengirim pengingat secara manual
async function kirimPengingat() {
    console.log('Memulai pengiriman pengingat manual...');
    try {
        const data = JSON.parse(fs.readFileSync('data.json', 'utf8'));
        let adaPerubahan = false;
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const waktuSekarangStr = `${d}-${m}-${y} ${hh}:${mm}`;

        for (const hutang of data) {
            let harusKirim = false;
            let detailJadwal = '';

            if (hutang.rutin === true) {
                harusKirim = true;
                detailJadwal = 'Rutin';
            } else if (hutang.rutin === false && hutang.status === 'pending') {
                harusKirim = true;
                detailJadwal = 'Spesifik (Pending)';
            }

            if (harusKirim) {
                let formatTanggalMasehi = hutang.tanggal;
                if (hutang.rutin === false) {
                    formatTanggalMasehi = formatIndonesianDate(hutang.tanggal, false);
                }
                const formatJumlahRupiah = parseInt(hutang.jumlah, 10).toLocaleString('id-ID');
                const pesan = `Halo ${hutang.nama}, pengingat hutang sebesar Rp${formatJumlahRupiah} sejak tanggal ${formatTanggalMasehi}. Mohon segera diselesaikan ya. Terima kasih!\nDikirim melalui chatbot.`;
                try {
                    const targetJid = hutang.nomor.includes('@') ? hutang.nomor : `${hutang.nomor}@c.us`;
                    await client.sendMessage(targetJid, pesan);
                    console.log(`[Manual - ${detailJadwal}] Pesan terkirim ke ${hutang.nama} (${hutang.nomor.split('@')[0]})`);
                    if (hutang.rutin === false) {
                        hutang.status = 'sukses';
                        hutang.waktu_terkirim = waktuSekarangStr;
                        adaPerubahan = true;
                    }
                } catch (err) {
                    console.error(`[Manual - ${detailJadwal}] Gagal mengirim ke ${hutang.nama} (${hutang.nomor.split('@')[0]}):`, err);
                }
            }
        }

        if (adaPerubahan) {
            fs.writeFileSync('data.json', JSON.stringify(data, null, 4), 'utf8');
        }
    } catch (error) {
        console.error('Gagal membaca data atau mengirim pengingat manual:', error);
    }
}

// Jadwal Pengecekan Setiap Menit
cron.schedule('* * * * *', () => {
    prosesPenjadwalan();
}, {
    scheduled: true,
    timezone: "Asia/Jakarta"
});

// Trigger Manual via WhatsApp (Mengirim "!kirim", "!set", "!lunas")
client.on('message_create', async (msg) => {
    // Pastikan perintah dikirim oleh pemilik bot (fromMe)
    if (!msg.fromMe) return;

    if (msg.body === '!kirim') {
        console.log(`Menerima perintah !kirim dari WhatsApp (${msg.from})`);
        kirimPengingat();
        try {
            await msg.reply('Pengingat hutang telah dikirim secara manual.');
        } catch (err) {
            console.error('Gagal mengirim reply konfirmasi:', err);
        }
    }

    else if (msg.body.startsWith('!set ')) {
        console.log(`Menerima perintah !set dari WhatsApp (${msg.to})`);
        const parts = msg.body.split(' ');
        if (parts.length < 3) {
            try {
                await msg.reply('Penggunaan: !set [jumlah] [tanggal] [jam - opsional]\nContoh:\n!set 50000 25-06-2026\n!set 50000 25-06-2026 15:00\n!set 25000 rutin');
            } catch (err) {
                console.error('Gagal mengirim reply panduan !set:', err);
            }
            return;
        }

        const recipientJid = msg.to;
        const cleanNumber = recipientJid.split('@')[0];
        
        // Lewati jika mengirim chat ke nomor sendiri (self chat)
        if (recipientJid.startsWith(client.info.wid.user)) {
            try {
                await msg.reply('Tidak dapat mengatur tagihan untuk nomor sendiri.');
            } catch (err) {
                console.error(err);
            }
            return;
        }

        const jumlah = parts[1];
        const jadwalRaw = parts.slice(2).join(' ');

        let rutin = false;
        let jadwal = '';
        let tanggal = '';
        let status = undefined;
        let parsedDate = null;

        if (jadwalRaw === 'rutin') {
            rutin = true;
            jadwal = 'mingguan';
            tanggal = 'Rutin';
        } else {
            rutin = false;
            
            // Parse tanggal secara longgar dan standarisasi ke DD-MM-YYYY HH:mm
            parsedDate = parseDateString(jadwalRaw);
            if (parsedDate.getTime() === 0) {
                try {
                    await msg.reply('Format tanggal salah. Gunakan DD-MM-YYYY [HH:mm]. Contoh: 2-7-2026 atau 02-07-2026 15:00');
                } catch (err) {
                    console.error(err);
                }
                return;
            }
            
            const targetY = parsedDate.getFullYear();
            const targetM = String(parsedDate.getMonth() + 1).padStart(2, '0');
            const targetD = String(parsedDate.getDate()).padStart(2, '0');
            const targetH = String(parsedDate.getHours()).padStart(2, '0');
            const targetMin = String(parsedDate.getMinutes()).padStart(2, '0');
            
            jadwal = `${targetD}-${targetM}-${targetY} ${targetH}:${targetMin}`;
            tanggal = `${targetD}-${targetM}-${targetY}`;
            status = 'pending';
        }

        try {
            // Ambil info nama kontak dari WhatsApp
            const contact = await client.getContactById(recipientJid);
            const name = contact.name || contact.pushname || 'Pelanggan';

            const data = JSON.parse(fs.readFileSync('data.json', 'utf8'));
            const existingIndex = data.findIndex(h => h.nomor === recipientJid || h.nomor === cleanNumber);

            const newEntry = {
                nama: name,
                nomor: recipientJid,
                jumlah: jumlah,
                tanggal: tanggal,
                rutin: rutin,
                jadwal: jadwal
            };
            if (status) newEntry.status = status;

            if (existingIndex !== -1) {
                data[existingIndex] = newEntry;
                console.log(`Mengubah data tagihan lama untuk ${name}`);
            } else {
                data.push(newEntry);
                console.log(`Menambahkan data tagihan baru untuk ${name}`);
            }

            fs.writeFileSync('data.json', JSON.stringify(data, null, 4), 'utf8');
            
            const formatJadwalRespon = rutin ? 'Rutin (Mingguan)' : formatIndonesianDate(parsedDate, true);
            await msg.reply(`Tagihan berhasil disimpan!\nNama: ${name}\nJumlah: Rp${parseInt(jumlah, 10).toLocaleString('id-ID')}\nJadwal: ${formatJadwalRespon}`);
        } catch (err) {
            console.error('Gagal memproses perintah !set:', err);
            try {
                await msg.reply('Gagal menyimpan tagihan ke database.');
            } catch (rErr) {
                console.error(rErr);
            }
        }
    }

    else if (msg.body === '!lunas') {
        console.log(`Menerima perintah !lunas dari WhatsApp (${msg.to})`);
        const recipientJid = msg.to;
        const cleanNumber = recipientJid.split('@')[0];

        try {
            const data = JSON.parse(fs.readFileSync('data.json', 'utf8'));
            const filteredData = data.filter(h => h.nomor !== recipientJid && h.nomor !== cleanNumber);
            
            if (data.length !== filteredData.length) {
                fs.writeFileSync('data.json', JSON.stringify(filteredData, null, 4), 'utf8');
                await msg.reply('Tagihan untuk kontak ini telah ditandai LUNAS dan dihapus dari daftar.');
                console.log(`Tagihan untuk nomor ${cleanNumber} berhasil dihapus.`);
            } else {
                await msg.reply('Kontak ini tidak ditemukan dalam daftar tagihan.');
            }
        } catch (err) {
            console.error('Gagal memproses perintah !lunas:', err);
            try {
                await msg.reply('Gagal memperbarui status lunas.');
            } catch (rErr) {
                console.error(rErr);
            }
        }
    }

    else if (msg.body === '!cek') {
        console.log(`Menerima perintah !cek dari WhatsApp (${msg.to})`);
        try {
            const data = JSON.parse(fs.readFileSync('data.json', 'utf8'));
            if (data.length === 0) {
                await msg.reply('📋 DAFTAR TAGIHAN BOT WA:\n\nDatabase kosong (tidak ada tagihan aktif).');
                return;
            }

            let rekap = '📋 DAFTAR TAGIHAN BOT WA:\n\n';
            data.forEach((h, index) => {
                const tipe = h.rutin ? `Rutin (${h.jadwal})` : `Sekali (${formatIndonesianDate(h.jadwal, true)})`;
                let statusTagihan = '';
                if (h.rutin) {
                    statusTagihan = 'AKTIF';
                } else {
                    statusTagihan = h.status === 'sukses' ? `TERKIRIM (${formatIndonesianDate(h.waktu_terkirim, true)})` : 'PENDING';
                }
                
                rekap += `${index + 1}. *${h.nama}*\n`;
                rekap += `   • Nomor: ${h.nomor.split('@')[0]}\n`;
                rekap += `   • Jumlah: Rp${parseInt(h.jumlah, 10).toLocaleString('id-ID')}\n`;
                rekap += `   • Tipe: ${tipe}\n`;
                rekap += `   • Status: ${statusTagihan}\n\n`;
            });

            await msg.reply(rekap.trim());
        } catch (err) {
            console.error('Gagal memproses perintah !cek:', err);
            try {
                await msg.reply('Gagal mengambil daftar tagihan dari database.');
            } catch (rErr) {
                console.error(rErr);
            }
        }
    }
});

// Trigger Manual via Terminal (Ketik "kirim" lalu Enter)
process.stdin.on('data', (data) => {
    const input = data.toString().trim();
    if (input === 'kirim') {
        console.log('Menerima perintah "kirim" dari terminal...');
        kirimPengingat();
    }
});

client.initialize();