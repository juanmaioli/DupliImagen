require('dotenv').config();

const path = require('path');
const express = require('express');
const vistasRoutes = require('./routes/vistas');
const apiRoutes = require('./routes/api');

const app = express();
const PORT = Number(process.env.PORT) || 3080;
const HOST = process.env.HOST || '127.0.0.1';

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '../public')));

app.use('/', vistasRoutes);
app.use('/api', apiRoutes);

app.listen(PORT, HOST, () => {
  console.log(`DupliImagen escuchando en http://${HOST}:${PORT}`);
});
