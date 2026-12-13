require('dotenv').config();

const fs = require('fs');
const https = require('https');
const path = require('path');
const express = require('express');
const vistasRoutes = require('./routes/vistas');
const apiRoutes = require('./routes/api');

const app = express();
const PORT = Number(process.env.PORT) || 3080;
const HOST = process.env.HOST || '127.0.0.1';
const SSL_CERT_PATH = process.env.SSL_CERT_PATH;
const SSL_KEY_PATH = process.env.SSL_KEY_PATH;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '../public')));

app.use('/', vistasRoutes);
app.use('/api', apiRoutes);

if (SSL_CERT_PATH && SSL_KEY_PATH) {
  const opcionesSsl = {
    cert: fs.readFileSync(SSL_CERT_PATH),
    key: fs.readFileSync(SSL_KEY_PATH)
  };
  https.createServer(opcionesSsl, app).listen(PORT, HOST, () => {
    console.log(`DupliImagen escuchando en https://${HOST}:${PORT}`);
  });
} else {
  app.listen(PORT, HOST, () => {
    console.log(`DupliImagen escuchando en http://${HOST}:${PORT}`);
  });
}
