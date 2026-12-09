require('dotenv').config();
const express = require('express');
const mysql = require('mysql2');
const session = require('express-session');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const ExcelJS = require('exceljs');

const app = express();

// Asegurar carpetas de subida
const dirDatasheets = path.join(__dirname, 'public', 'uploads', 'datasheets');
const dirManuales = path.join(__dirname, 'public', 'uploads', 'manuales');
const dirTemp = path.join(__dirname, 'uploads_temp');
fs.mkdirSync(dirDatasheets, { recursive: true });
fs.mkdirSync(dirManuales, { recursive: true });
fs.mkdirSync(dirTemp, { recursive: true });

// Conexión a MySQL
const db = mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    allowPublicKeyRetrieval: true
});

db.connect((err) => {
    if (err) {
        console.error('Error conectando a MySQL:', err.message);
        return;
    }
    console.log('Conectado a MySQL:', process.env.DB_NAME);
});

const dbPromise = db.promise();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax' }
}));

// Configuración de Multer para PDFs y Excel
const storagePdf = multer.diskStorage({
    destination: (req, file, cb) => {
        if (req.baseUrl.includes('equipos') || req.path.includes('manual')) {
            cb(null, dirManuales);
        } else {
            cb(null, dirDatasheets);
        }
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        const limpio = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
        cb(null, `${Date.now()}_${limpio}${ext}`);
    }
});

const uploadPdf = multer({
    storage: storagePdf,
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/pdf') cb(null, true);
        else cb(new Error('Solo se permiten archivos PDF.'));
    }
});

const uploadExcel = multer({ dest: dirTemp });

// Middlewares de autenticación y roles
function requireLogin(req, res, next) {
    if (!req.session.usuario) {
        if (req.path.startsWith('/api/')) {
            return res.status(401).json({ error: 'Sesión no iniciada' });
        }
        return res.redirect('/login.html');
    }
    next();
}

function requireAdmin(req, res, next) {
    if (!req.session.usuario || req.session.usuario.rol !== 'administrador') {
        return res.status(403).json({ error: 'Acceso denegado: solo administradores.' });
    }
    next();
}

// ============================================================================
// RUTAS PÚBLICAS (LOGIN Y REGISTRO EXCLUSIVO PARA ESTUDIANTES)
// ============================================================================
app.get('/login.html', (req, res) => {
    if (req.session.usuario) return res.redirect('/index.html');
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.get('/registro.html', (req, res) => {
    if (req.session.usuario) return res.redirect('/index.html');
    res.sendFile(path.join(__dirname, 'public', 'registro.html'));
});

app.get('/styles.css', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'styles.css'));
});

app.post('/api/registro', async (req, res) => {
    try {
        const { nombre, matricula_o_nomina, correo, password } = req.body;
        if (!nombre || !matricula_o_nomina || !correo || !password) {
            return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
        }

        const hash = await bcrypt.hash(password, 10);
        await dbPromise.query(
            "INSERT INTO usuarios (nombre, matricula_o_nomina, correo, password, rol) VALUES (?, ?, ?, ?, 'estudiante')",
            [nombre.trim(), matricula_o_nomina.trim(), correo.trim(), hash]
        );

        res.json({ mensaje: 'Cuenta de estudiante creada correctamente. Ya puedes iniciar sesión.' });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ error: 'La matrícula o el correo ya están registrados.' });
        }
        res.status(500).json({ error: 'Error al registrar usuario.' });
    }
});

app.post('/api/login', async (req, res) => {
    try {
        const { identificador, password } = req.body;
        if (!identificador || !password) {
            return res.status(400).json({ error: 'Ingresa tu matrícula/correo y contraseña.' });
        }

        const [rows] = await dbPromise.query(
            'SELECT * FROM usuarios WHERE matricula_o_nomina = ? OR correo = ?',
            [identificador.trim(), identificador.trim()]
        );

        if (rows.length === 0) {
            return res.status(401).json({ error: 'Credenciales incorrectas.' });
        }

        const user = rows[0];
        const valido = await bcrypt.compare(password, user.password);
        if (!valido) {
            return res.status(401).json({ error: 'Credenciales incorrectas.' });
        }

        req.session.usuario = {
            id_usuario: user.id_usuario,
            nombre: user.nombre,
            matricula_o_nomina: user.matricula_o_nomina,
            correo: user.correo,
            rol: user.rol
        };

        res.json({ mensaje: 'Bienvenido', usuario: req.session.usuario });
    } catch (err) {
        res.status(500).json({ error: 'Error interno al iniciar sesión.' });
    }
});

app.post('/api/logout', (req, res) => {
    req.session.destroy(() => {
        res.json({ mensaje: 'Sesión cerrada' });
    });
});

// ============================================================================
// PROTECCIÓN GLOBAL PARA EL RESTO DE VISTAS Y APIs
// ============================================================================
app.use(requireLogin);
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/sesion', (req, res) => {
    res.json({ usuario: req.session.usuario });
});

// ============================================================================
// MÓDULO 1: MATERIALES DE CASETA + PDF + EXCEL
// ============================================================================
app.get('/api/materiales', async (req, res) => {
    try {
        const q = `%${(req.query.q || '').trim()}%`;
        const cat = (req.query.categoria || '').trim();
        let sql = 'SELECT * FROM materiales WHERE nombre LIKE ?';
        const params = [q];
        if (cat) {
            sql += ' AND categoria = ?';
            params.push(cat);
        }
        sql += ' ORDER BY nombre ASC';
        const [rows] = await dbPromise.query(sql, params);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Error al cargar materiales.' });
    }
});

app.post('/api/materiales', requireAdmin, uploadPdf.single('datasheet'), async (req, res) => {
    try {
        const { nombre, categoria, stock_total, es_consumible } = req.body;
        const total = parseInt(stock_total, 10) || 0;
        const consumible = es_consumible === 'true' || es_consumible === '1' ? 1 : 0;
        const rutaPdf = req.file ? `/uploads/datasheets/${req.file.filename}` : null;

        await dbPromise.query(
            'INSERT INTO materiales (nombre, categoria, stock_total, stock_disponible, es_consumible, ruta_datasheet_pdf) VALUES (?, ?, ?, ?, ?, ?)',
            [nombre.trim(), categoria, total, total, consumible, rutaPdf]
        );
        res.json({ mensaje: 'Material registrado en caseta.' });
    } catch (err) {
        res.status(500).json({ error: 'Error al guardar material.' });
    }
});

app.put('/api/materiales/:id', requireAdmin, uploadPdf.single('datasheet'), async (req, res) => {
    try {
        const { id } = req.params;
        const { nombre, categoria, stock_total, stock_disponible, es_consumible } = req.body;
        const consumible = es_consumible === 'true' || es_consumible === '1' ? 1 : 0;

        if (req.file) {
            const rutaPdf = `/uploads/datasheets/${req.file.filename}`;
            await dbPromise.query(
                'UPDATE materiales SET nombre=?, categoria=?, stock_total=?, stock_disponible=?, es_consumible=?, ruta_datasheet_pdf=? WHERE id_material=?',
                [nombre.trim(), categoria, stock_total, stock_disponible, consumible, rutaPdf, id]
            );
        } else {
            await dbPromise.query(
                'UPDATE materiales SET nombre=?, categoria=?, stock_total=?, stock_disponible=?, es_consumible=? WHERE id_material=?',
                [nombre.trim(), categoria, stock_total, stock_disponible, consumible, id]
            );
        }
        res.json({ mensaje: 'Material actualizado.' });
    } catch (err) {
        res.status(500).json({ error: 'Error al actualizar material.' });
    }
});

app.delete('/api/materiales/:id', requireAdmin, async (req, res) => {
    try {
        await dbPromise.query('DELETE FROM materiales WHERE id_material = ?', [req.params.id]);
        res.json({ mensaje: 'Material eliminado.' });
    } catch (err) {
        res.status(400).json({ error: 'No se puede eliminar: tiene préstamos vinculados.' });
    }
});

// Exportar materiales a Excel (.xlsx)
app.get('/api/materiales/excel', requireAdmin, async (req, res) => {
    try {
        const [rows] = await dbPromise.query('SELECT id_material, nombre, categoria, stock_total, stock_disponible, es_consumible FROM materiales ORDER BY id_material ASC');
        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('Inventario_Caseta');

        ws.columns = [
            { header: 'ID', key: 'id_material', width: 8 },
            { header: 'Nombre', key: 'nombre', width: 38 },
            { header: 'Categoria', key: 'categoria', width: 16 },
            { header: 'Stock_Total', key: 'stock_total', width: 14 },
            { header: 'Stock_Disponible', key: 'stock_disponible', width: 18 },
            { header: 'Es_Consumible', key: 'es_consumible', width: 16 }
        ];

        rows.forEach(r => {
            ws.addRow({
                ...r,
                es_consumible: r.es_consumible ? 'SI' : 'NO'
            });
        });

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="inventario_caseta_itt.xlsx"');
        await wb.xlsx.write(res);
        res.end();
    } catch (err) {
        res.status(500).json({ error: 'Error al exportar Excel.' });
    }
});

// Importar materiales desde Excel (.xlsx)
app.post('/api/materiales/excel', requireAdmin, uploadExcel.single('archivo'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Selecciona un archivo .xlsx' });
    try {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.readFile(req.file.path);
        const ws = wb.worksheets[0];
        const ahoraUtc = new Date();
        let procesados = 0;

        for (let i = 2; i <= ws.rowCount; i++) {
            const row = ws.getRow(i);
            const nombre = String(row.getCell(2).value || row.getCell(1).value || '').trim();
            if (!nombre) continue;

            const tieneId = !isNaN(Number(row.getCell(1).value)) && row.getCell(2).value;
            const colOffset = tieneId ? 1 : 0;

            const nom = String(row.getCell(1 + colOffset).value || '').trim();
            const catRaw = String(row.getCell(2 + colOffset).value || 'componente').trim().toLowerCase();
            const cat = ['instrumento', 'puntas', 'herramienta', 'componente'].includes(catRaw) ? catRaw : 'componente';
            const total = parseInt(row.getCell(3 + colOffset).value, 10) || 0;
            const disp = row.getCell(4 + colOffset).value !== null ? parseInt(row.getCell(4 + colOffset).value, 10) : total;
            const consRaw = String(row.getCell(5 + colOffset).value || '').trim().toUpperCase();
            const cons = (consRaw === 'SI' || consRaw === '1' || consRaw === 'TRUE') ? 1 : 0;

            const [existe] = await dbPromise.query('SELECT id_material FROM materiales WHERE nombre = ?', [nom]);
            if (existe.length > 0) {
                await dbPromise.query(
                    'UPDATE materiales SET categoria=?, stock_total=?, stock_disponible=?, es_consumible=?, importado_utc=? WHERE id_material=?',
                    [cat, total, disp, cons, ahoraUtc, existe[0].id_material]
                );
            } else {
                await dbPromise.query(
                    'INSERT INTO materiales (nombre, categoria, stock_total, stock_disponible, es_consumible, importado_utc) VALUES (?, ?, ?, ?, ?, ?)',
                    [nom, cat, total, disp, cons, ahoraUtc]
                );
            }
            procesados++;
        }

        fs.unlinkSync(req.file.path);
        res.json({ mensaje: `Importación completada: ${procesados} materiales procesados.` });
    } catch (err) {
        if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        res.status(500).json({ error: 'Error al leer el archivo Excel.' });
    }
});

app.get('/api/materiales/ultima-importacion', async (req, res) => {
    try {
        const [rows] = await dbPromise.query('SELECT MAX(importado_utc) AS ultima FROM materiales');
        res.json({ ultima: rows[0].ultima });
    } catch (err) {
        res.status(500).json({ error: 'Error al consultar importación.' });
    }
});

// ============================================================================
// MÓDULO 2: PRÉSTAMOS Y SOLICITUDES DE CASETA
// ============================================================================
app.get('/api/prestamos', async (req, res) => {
    try {
        const user = req.session.usuario;
        let sql = `
            SELECT p.*, est.nombre AS nombre_estudiante, est.matricula_o_nomina, enc.nombre AS nombre_encargado
            FROM prestamos p
            JOIN usuarios est ON p.id_estudiante = est.id_usuario
            LEFT JOIN usuarios enc ON p.id_encargado = enc.id_usuario
        `;
        const params = [];
        if (user.rol !== 'administrador') {
            sql += ' WHERE p.id_estudiante = ?';
            params.push(user.id_usuario);
        }
        sql += ' ORDER BY FIELD(p.estado, "pendiente", "activo", "devuelto", "rechazado"), p.fecha_prestamo DESC';

        const [prestamos] = await dbPromise.query(sql, params);
        for (const p of prestamos) {
            const [detalles] = await dbPromise.query(
                `SELECT dp.*, m.nombre AS material, m.es_consumible 
                 FROM detalle_prestamo dp 
                 JOIN materiales m ON dp.id_material = m.id_material 
                 WHERE dp.id_prestamo = ?`,
                [p.id_prestamo]
            );
            p.detalles = detalles;
        }
        res.json(prestamos);
    } catch (err) {
        res.status(500).json({ error: 'Error al obtener préstamos.' });
    }
});

// Solicitud previa hecha por el estudiante
app.post('/api/prestamos/solicitar', async (req, res) => {
    const { laboratorio, items } = req.body;
    if (!laboratorio || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Selecciona el laboratorio y al menos un material.' });
    }

    try {
        await dbPromise.beginTransaction();
        const idEstudiante = req.session.usuario.id_usuario;

        const [resPrestamo] = await dbPromise.query(
            "INSERT INTO prestamos (laboratorio, id_estudiante, id_encargado, estado) VALUES (?, ?, NULL, 'pendiente')",
            [laboratorio, idEstudiante]
        );
        const idPrestamo = resPrestamo.insertId;

        for (const item of items) {
            const [matRows] = await dbPromise.query(
                'SELECT stock_disponible, nombre FROM materiales WHERE id_material = ?',
                [item.id_material]
            );
            if (matRows.length === 0 || matRows[0].stock_disponible < item.cantidad) {
                await dbPromise.rollback();
                return res.status(400).json({ error: `Stock insuficiente para ${matRows[0]?.nombre || 'el material'}.` });
            }

            await dbPromise.query(
                'INSERT INTO detalle_prestamo (id_prestamo, id_material, cantidad, devuelto) VALUES (?, ?, ?, 0)',
                [idPrestamo, item.id_material, item.cantidad]
            );
        }

        await dbPromise.commit();
        res.json({ mensaje: 'Solicitud enviada a caseta. Pasa a ventanilla para recoger tu material.' });
    } catch (err) {
        await dbPromise.rollback();
        res.status(500).json({ error: 'Error al enviar solicitud.' });
    }
});

// Aprobar solicitud pendiente
app.put('/api/prestamos/:id/aprobar', requireAdmin, async (req, res) => {
    const idPrestamo = req.params.id;
    const idEncargado = req.session.usuario.id_usuario;

    try {
        await dbPromise.beginTransaction();

        const [prestRows] = await dbPromise.query(
            "SELECT estado FROM prestamos WHERE id_prestamo = ? FOR UPDATE",
            [idPrestamo]
        );
        if (prestRows.length === 0 || prestRows[0].estado !== 'pendiente') {
            await dbPromise.rollback();
            return res.status(400).json({ error: 'Esta solicitud ya fue procesada.' });
        }

        const [detalles] = await dbPromise.query(
            'SELECT * FROM detalle_prestamo WHERE id_prestamo = ?',
            [idPrestamo]
        );

        let todosConsumibles = true;
        for (const d of detalles) {
            const [matRows] = await dbPromise.query(
                'SELECT stock_disponible, es_consumible, nombre FROM materiales WHERE id_material = ? FOR UPDATE',
                [d.id_material]
            );
            if (matRows.length === 0 || matRows[0].stock_disponible < d.cantidad) {
                await dbPromise.rollback();
                return res.status(400).json({ error: `Stock insuficiente para aprobar ${matRows[0]?.nombre || 'el material'}.` });
            }

            const esCons = Boolean(matRows[0].es_consumible);
            if (!esCons) todosConsumibles = false;

            if (esCons) {
                await dbPromise.query(
                    'UPDATE materiales SET stock_disponible = stock_disponible - ?, stock_total = stock_total - ? WHERE id_material = ?',
                    [d.cantidad, d.cantidad, d.id_material]
                );
                await dbPromise.query('UPDATE detalle_prestamo SET devuelto = 1 WHERE id_detalle = ?', [d.id_detalle]);
            } else {
                await dbPromise.query(
                    'UPDATE materiales SET stock_disponible = stock_disponible - ? WHERE id_material = ?',
                    [d.cantidad, d.id_material]
                );
            }
        }

        const estadoFinal = todosConsumibles ? 'devuelto' : 'activo';
        const fechaDev = todosConsumibles ? ', fecha_devolucion = NOW()' : '';
        await dbPromise.query(
            `UPDATE prestamos SET id_encargado = ?, estado = ?, fecha_prestamo = NOW()${fechaDev} WHERE id_prestamo = ?`,
            [idEncargado, estadoFinal, idPrestamo]
        );

        await dbPromise.commit();
        res.json({ mensaje: 'Solicitud aprobada y material entregado.' });
    } catch (err) {
        await dbPromise.rollback();
        res.status(500).json({ error: 'Error al aprobar solicitud.' });
    }
});

// Rechazar solicitud pendiente
app.put('/api/prestamos/:id/rechazar', requireAdmin, async (req, res) => {
    try {
        await dbPromise.query(
            "UPDATE prestamos SET estado = 'rechazado', id_encargado = ? WHERE id_prestamo = ? AND estado = 'pendiente'",
            [req.session.usuario.id_usuario, req.params.id]
        );
        res.json({ mensaje: 'Solicitud rechazada.' });
    } catch (err) {
        res.status(500).json({ error: 'Error al rechazar solicitud.' });
    }
});

// Préstamo directo en ventanilla por el administrador
app.post('/api/prestamos', requireAdmin, async (req, res) => {
    const { matricula_estudiante, laboratorio, items } = req.body;
    if (!matricula_estudiante || !laboratorio || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Completa la matrícula, el laboratorio y al menos un material.' });
    }

    try {
        await dbPromise.beginTransaction();

        const [estRows] = await dbPromise.query(
            "SELECT id_usuario FROM usuarios WHERE matricula_o_nomina = ? AND rol = 'estudiante'",
            [matricula_estudiante.trim()]
        );
        if (estRows.length === 0) {
            await dbPromise.rollback();
            return res.status(404).json({ error: 'No se encontró ningún estudiante con esa matrícula.' });
        }

        const idEstudiante = estRows[0].id_usuario;
        const idEncargado = req.session.usuario.id_usuario;

        const [resPrestamo] = await dbPromise.query(
            'INSERT INTO prestamos (laboratorio, id_estudiante, id_encargado) VALUES (?, ?, ?)',
            [laboratorio, idEstudiante, idEncargado]
        );
        const idPrestamo = resPrestamo.insertId;

        let todosConsumibles = true;

        for (const item of items) {
            const [matRows] = await dbPromise.query(
                'SELECT stock_disponible, stock_total, es_consumible, nombre FROM materiales WHERE id_material = ? FOR UPDATE',
                [item.id_material]
            );
            if (matRows.length === 0 || matRows[0].stock_disponible < item.cantidad) {
                await dbPromise.rollback();
                return res.status(400).json({ error: `Stock insuficiente para ${matRows[0]?.nombre || 'el material'}.` });
            }

            const esCons = Boolean(matRows[0].es_consumible);
            if (!esCons) todosConsumibles = false;

            await dbPromise.query(
                'INSERT INTO detalle_prestamo (id_prestamo, id_material, cantidad, devuelto) VALUES (?, ?, ?, ?)',
                [idPrestamo, item.id_material, item.cantidad, esCons ? 1 : 0]
            );

            if (esCons) {
                await dbPromise.query(
                    'UPDATE materiales SET stock_disponible = stock_disponible - ?, stock_total = stock_total - ? WHERE id_material = ?',
                    [item.cantidad, item.cantidad, item.id_material]
                );
            } else {
                await dbPromise.query(
                    'UPDATE materiales SET stock_disponible = stock_disponible - ? WHERE id_material = ?',
                    [item.cantidad, item.id_material]
                );
            }
        }

        if (todosConsumibles) {
            await dbPromise.query(
                "UPDATE prestamos SET estado = 'devuelto', fecha_devolucion = NOW() WHERE id_prestamo = ?",
                [idPrestamo]
            );
        }

        await dbPromise.commit();
        res.json({ mensaje: 'Vale de préstamo registrado correctamente.' });
    } catch (err) {
        await dbPromise.rollback();
        res.status(500).json({ error: 'Error al registrar préstamo.' });
    }
});

app.put('/api/prestamos/:id/devolver', requireAdmin, async (req, res) => {
    const idPrestamo = req.params.id;
    try {
        await dbPromise.beginTransaction();

        const [detalles] = await dbPromise.query(
            'SELECT * FROM detalle_prestamo WHERE id_prestamo = ? AND devuelto = FALSE',
            [idPrestamo]
        );

        for (const d of detalles) {
            await dbPromise.query(
                'UPDATE materiales SET stock_disponible = stock_disponible + ? WHERE id_material = ?',
                [d.cantidad, d.id_material]
            );
            await dbPromise.query(
                'UPDATE detalle_prestamo SET devuelto = TRUE WHERE id_detalle = ?',
                [d.id_detalle]
            );
        }

        await dbPromise.query(
            "UPDATE prestamos SET estado = 'devuelto', fecha_devolucion = NOW() WHERE id_prestamo = ?",
            [idPrestamo]
        );

        await dbPromise.commit();
        res.json({ mensaje: 'Material devuelto e inventario reintegrado.' });
    } catch (err) {
        await dbPromise.rollback();
        res.status(500).json({ error: 'Error al registrar devolución.' });
    }
});

// ============================================================================
// MÓDULO 3: EQUIPOS FIJOS POR LABORATORIO Y MESA + MANUALES PDF
// ============================================================================
app.get('/api/equipos', async (req, res) => {
    try {
        const lab = (req.query.laboratorio || 'analogica').trim();
        const [rows] = await dbPromise.query(
            'SELECT * FROM equipos_mesa WHERE laboratorio = ? ORDER BY numero_mesa ASC, id_equipo ASC',
            [lab]
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Error al cargar equipos de mesa.' });
    }
});

app.put('/api/equipos/:id/estado', requireAdmin, async (req, res) => {
    try {
        const { estado } = req.body;
        await dbPromise.query('UPDATE equipos_mesa SET estado = ? WHERE id_equipo = ?', [estado, req.params.id]);
        res.json({ mensaje: 'Estado del equipo actualizado.' });
    } catch (err) {
        res.status(500).json({ error: 'Error al actualizar estado.' });
    }
});

app.post('/api/equipos/:id/manual', requireAdmin, uploadPdf.single('manual'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'Selecciona un archivo PDF.' });
        const ruta = `/uploads/manuales/${req.file.filename}`;
        await dbPromise.query('UPDATE equipos_mesa SET ruta_manual_pdf = ? WHERE id_equipo = ?', [ruta, req.params.id]);
        res.json({ mensaje: 'Manual PDF cargado correctamente.' });
    } catch (err) {
        res.status(500).json({ error: 'Error al subir manual.' });
    }
});

// ============================================================================
// MÓDULO 4: REPORTES DE MANTENIMIENTO
// ============================================================================
app.get('/api/mantenimientos', async (req, res) => {
    try {
        const [rows] = await dbPromise.query(`
            SELECT m.*, e.laboratorio, e.numero_mesa, e.tipo_equipo, e.marca_modelo, e.numero_serie, u.nombre AS reportado_por
            FROM mantenimientos m
            JOIN equipos_mesa e ON m.id_equipo = e.id_equipo
            JOIN usuarios u ON m.id_usuario_reporta = u.id_usuario
            ORDER BY m.fecha_reporte DESC
        `);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Error al cargar reportes de mantenimiento.' });
    }
});

app.post('/api/mantenimientos', async (req, res) => {
    try {
        const { id_equipo, descripcion_falla } = req.body;
        if (!id_equipo || !descripcion_falla) {
            return res.status(400).json({ error: 'Selecciona el equipo y describe la falla.' });
        }

        await dbPromise.query(
            'INSERT INTO mantenimientos (id_equipo, id_usuario_reporta, descripcion_falla) VALUES (?, ?, ?)',
            [id_equipo, req.session.usuario.id_usuario, descripcion_falla.trim()]
        );
        await dbPromise.query("UPDATE equipos_mesa SET estado = 'revision' WHERE id_equipo = ?", [id_equipo]);

        res.json({ mensaje: 'Reporte enviado. El equipo pasó a estado de revisión.' });
    } catch (err) {
        res.status(500).json({ error: 'Error al levantar reporte.' });
    }
});

app.put('/api/mantenimientos/:id', requireAdmin, async (req, res) => {
    try {
        const { estado_reporte, accion_realizada, id_equipo } = req.body;
        await dbPromise.query(
            'UPDATE mantenimientos SET estado_reporte = ?, accion_realizada = ? WHERE id_mantenimiento = ?',
            [estado_reporte, accion_realizada || null, req.params.id]
        );

        if (estado_reporte === 'resuelto' && id_equipo) {
            await dbPromise.query("UPDATE equipos_mesa SET estado = 'operativo' WHERE id_equipo = ?", [id_equipo]);
        }
        res.json({ mensaje: 'Reporte de mantenimiento actualizado.' });
    } catch (err) {
        res.status(500).json({ error: 'Error al actualizar mantenimiento.' });
    }
});

app.listen(3000, () => {
    console.log('Servidor corriendo en http://localhost:3000');
});