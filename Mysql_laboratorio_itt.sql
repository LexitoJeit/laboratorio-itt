-- ============================================================================
-- SCRIPT COMPLETO: SISTEMA DE INVENTARIO Y PRÉSTAMOS - LABS. ELECTRÓNICA ITT
-- Caseta centralizada + 3 Laboratorios (Analógica, Digital y Potencia)
-- ============================================================================

-- 1. Crear y seleccionar la base de datos
DROP DATABASE IF EXISTS laboratorio_electronica_itt;
CREATE DATABASE laboratorio_electronica_itt;
USE laboratorio_electronica_itt;

-- 2. Crear o actualizar el usuario dedicado para el servidor Node.js
CREATE USER IF NOT EXISTS 'usuario'@'localhost' IDENTIFIED BY 'password';
ALTER USER 'usuario'@'localhost' IDENTIFIED BY 'password';
GRANT SELECT, INSERT, UPDATE, DELETE ON laboratorio_electronica_itt.* TO 'usuario'@'localhost';
FLUSH PRIVILEGES;

-- 3. Tabla: usuarios
CREATE TABLE usuarios (
    id_usuario INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    matricula_o_nomina VARCHAR(30) NOT NULL UNIQUE,
    correo VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    rol ENUM('administrador', 'estudiante') NOT NULL DEFAULT 'estudiante',
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 4. Tabla: materiales (caseta centralizada)
CREATE TABLE materiales (
    id_material INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    categoria ENUM('instrumento', 'puntas', 'herramienta', 'componente') NOT NULL,
    stock_total INT NOT NULL DEFAULT 0,
    stock_disponible INT NOT NULL DEFAULT 0,
    es_consumible BOOLEAN NOT NULL DEFAULT FALSE,
    ruta_datasheet_pdf VARCHAR(255) NULL,
    importado_utc DATETIME NULL,
    INDEX idx_material_nombre (nombre),
    INDEX idx_material_categoria (categoria)
) ENGINE=InnoDB;

-- 5. Tabla: prestamos (indica a qué laboratorio se lleva el material)
CREATE TABLE prestamos (
    id_prestamo INT AUTO_INCREMENT PRIMARY KEY,
    laboratorio ENUM('analogica', 'digital', 'potencia') NOT NULL DEFAULT 'analogica',
    id_estudiante INT NOT NULL,
    id_encargado INT NULL,
    fecha_prestamo TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_devolucion DATETIME NULL,
    estado ENUM('pendiente', 'activo', 'devuelto', 'rechazado', 'parcial') NOT NULL DEFAULT 'activo',
    CONSTRAINT fk_prestamo_estudiante FOREIGN KEY (id_estudiante) REFERENCES usuarios(id_usuario),
    CONSTRAINT fk_prestamo_encargado FOREIGN KEY (id_encargado) REFERENCES usuarios(id_usuario)
) ENGINE=InnoDB;

-- 6. Tabla: detalle_prestamo
CREATE TABLE detalle_prestamo (
    id_detalle INT AUTO_INCREMENT PRIMARY KEY,
    id_prestamo INT NOT NULL,
    id_material INT NOT NULL,
    cantidad INT NOT NULL DEFAULT 1,
    devuelto BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_detalle_prestamo FOREIGN KEY (id_prestamo) REFERENCES prestamos(id_prestamo) ON DELETE CASCADE,
    CONSTRAINT fk_detalle_material FOREIGN KEY (id_material) REFERENCES materiales(id_material)
) ENGINE=InnoDB;

-- 7. Tabla: equipos_mesa (8 mesas fijas por cada laboratorio)
CREATE TABLE equipos_mesa (
    id_equipo INT AUTO_INCREMENT PRIMARY KEY,
    laboratorio ENUM('analogica', 'digital', 'potencia') NOT NULL DEFAULT 'analogica',
    numero_mesa INT NOT NULL,
    tipo_equipo VARCHAR(80) NOT NULL,
    marca_modelo VARCHAR(100) NOT NULL,
    numero_serie VARCHAR(60) NOT NULL UNIQUE,
    estado ENUM('operativo', 'revision', 'fuera_de_servicio') NOT NULL DEFAULT 'operativo',
    ruta_manual_pdf VARCHAR(255) NULL,
    INDEX idx_equipo_lab_mesa (laboratorio, numero_mesa)
) ENGINE=InnoDB;

-- 8. Tabla: mantenimientos
CREATE TABLE mantenimientos (
    id_mantenimiento INT AUTO_INCREMENT PRIMARY KEY,
    id_equipo INT NOT NULL,
    id_usuario_reporta INT NOT NULL,
    descripcion_falla TEXT NOT NULL,
    accion_realizada TEXT NULL,
    fecha_reporte TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    estado_reporte ENUM('pendiente', 'en_proceso', 'resuelto') NOT NULL DEFAULT 'pendiente',
    CONSTRAINT fk_mant_equipo FOREIGN KEY (id_equipo) REFERENCES equipos_mesa(id_equipo),
    CONSTRAINT fk_mant_usuario FOREIGN KEY (id_usuario_reporta) REFERENCES usuarios(id_usuario)
) ENGINE=InnoDB;

-- 9. Vista para consultar el historial de préstamos con laboratorio y nombres reales
CREATE VIEW vista_prestamos_detalle AS
SELECT 
    p.id_prestamo,
    p.laboratorio,
    est.matricula_o_nomina AS matricula_estudiante,
    est.nombre AS nombre_estudiante,
    enc.nombre AS nombre_encargado,
    m.nombre AS material,
    m.categoria,
    dp.cantidad,
    dp.devuelto,
    p.fecha_prestamo,
    p.fecha_devolucion,
    p.estado
FROM prestamos p
JOIN usuarios est ON p.id_estudiante = est.id_usuario
LEFT JOIN usuarios enc ON p.id_encargado = enc.id_usuario
JOIN detalle_prestamo dp ON p.id_prestamo = dp.id_prestamo
JOIN materiales m ON dp.id_material = m.id_material;

-- 10. Datos iniciales de materiales en ventanilla
INSERT INTO materiales (nombre, categoria, stock_total, stock_disponible, es_consumible, ruta_datasheet_pdf) VALUES
('Multímetro Digital Fluke 115', 'instrumento', 12, 12, FALSE, NULL),
('Juego de Puntas de Osciloscopio BNC', 'puntas', 15, 15, FALSE, NULL),
('Juego de Puntas Banana-Caimán (Fuente/Generador)', 'puntas', 20, 20, FALSE, NULL),
('Pinzas de Corte y Punta Fina', 'herramienta', 10, 10, FALSE, NULL),
('CI 74LS08', 'componente', 10, 10, TRUE, NULL),
('CI 74LS32', 'componente', 10, 10, TRUE, NULL),
('CI 74LS04', 'componente', 10, 10, TRUE, NULL),
('Transistor JFET 2N3819', 'componente', 50, 50, TRUE, NULL),
('Tiristor SCR MCR100-6A', 'componente', 40, 40, TRUE, NULL),
('Amplificador Operacional LM741', 'componente', 60, 60, TRUE, NULL);

-- 11. Datos iniciales de las 8 mesas completas por cada laboratorio (mismos equipos fijos por mesa)
INSERT INTO equipos_mesa (laboratorio, numero_mesa, tipo_equipo, marca_modelo, numero_serie, estado) VALUES
-- LABORATORIO DE ELECTRÓNICA ANALÓGICA (8 mesas)
('analogica', 1, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'ANA-TEK-M1-001', 'operativo'),
('analogica', 1, 'Fuente de Poder DC', 'BK Precision 1672', 'ANA-BKP-M1-002', 'operativo'),
('analogica', 1, 'Generador de Funciones', 'Rigol DG1022', 'ANA-RIG-M1-003', 'operativo'),
('analogica', 2, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'ANA-TEK-M2-001', 'operativo'),
('analogica', 2, 'Fuente de Poder DC', 'BK Precision 1672', 'ANA-BKP-M2-002', 'operativo'),
('analogica', 2, 'Generador de Funciones', 'Rigol DG1022', 'ANA-RIG-M2-003', 'operativo'),
('analogica', 3, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'ANA-TEK-M3-001', 'operativo'),
('analogica', 3, 'Fuente de Poder DC', 'BK Precision 1672', 'ANA-BKP-M3-002', 'operativo'),
('analogica', 3, 'Generador de Funciones', 'Rigol DG1022', 'ANA-RIG-M3-003', 'operativo'),
('analogica', 4, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'ANA-TEK-M4-001', 'revision'),
('analogica', 4, 'Fuente de Poder DC', 'BK Precision 1672', 'ANA-BKP-M4-002', 'operativo'),
('analogica', 4, 'Generador de Funciones', 'Rigol DG1022', 'ANA-RIG-M4-003', 'operativo'),
('analogica', 5, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'ANA-TEK-M5-001', 'operativo'),
('analogica', 5, 'Fuente de Poder DC', 'BK Precision 1672', 'ANA-BKP-M5-002', 'operativo'),
('analogica', 5, 'Generador de Funciones', 'Rigol DG1022', 'ANA-RIG-M5-003', 'operativo'),
('analogica', 6, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'ANA-TEK-M6-001', 'operativo'),
('analogica', 6, 'Fuente de Poder DC', 'BK Precision 1672', 'ANA-BKP-M6-002', 'operativo'),
('analogica', 6, 'Generador de Funciones', 'Rigol DG1022', 'ANA-RIG-M6-003', 'operativo'),
('analogica', 7, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'ANA-TEK-M7-001', 'operativo'),
('analogica', 7, 'Fuente de Poder DC', 'BK Precision 1672', 'ANA-BKP-M7-002', 'operativo'),
('analogica', 7, 'Generador de Funciones', 'Rigol DG1022', 'ANA-RIG-M7-003', 'operativo'),
('analogica', 8, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'ANA-TEK-M8-001', 'operativo'),
('analogica', 8, 'Fuente de Poder DC', 'BK Precision 1672', 'ANA-BKP-M8-002', 'operativo'),
('analogica', 8, 'Generador de Funciones', 'Rigol DG1022', 'ANA-RIG-M8-003', 'operativo'),

-- LABORATORIO DE ELECTRÓNICA DIGITAL (8 mesas)
('digital', 1, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'DIG-TEK-M1-001', 'operativo'),
('digital', 1, 'Fuente de Poder DC', 'BK Precision 1672', 'DIG-BKP-M1-002', 'operativo'),
('digital', 1, 'Generador de Funciones', 'Rigol DG1022', 'DIG-RIG-M1-003', 'operativo'),
('digital', 2, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'DIG-TEK-M2-001', 'operativo'),
('digital', 2, 'Fuente de Poder DC', 'BK Precision 1672', 'DIG-BKP-M2-002', 'operativo'),
('digital', 2, 'Generador de Funciones', 'Rigol DG1022', 'DIG-RIG-M2-003', 'operativo'),
('digital', 3, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'DIG-TEK-M3-001', 'operativo'),
('digital', 3, 'Fuente de Poder DC', 'BK Precision 1672', 'DIG-BKP-M3-002', 'operativo'),
('digital', 3, 'Generador de Funciones', 'Rigol DG1022', 'DIG-RIG-M3-003', 'operativo'),
('digital', 4, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'DIG-TEK-M4-001', 'operativo'),
('digital', 4, 'Fuente de Poder DC', 'BK Precision 1672', 'DIG-BKP-M4-002', 'operativo'),
('digital', 4, 'Generador de Funciones', 'Rigol DG1022', 'DIG-RIG-M4-003', 'operativo'),
('digital', 5, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'DIG-TEK-M5-001', 'operativo'),
('digital', 5, 'Fuente de Poder DC', 'BK Precision 1672', 'DIG-BKP-M5-002', 'operativo'),
('digital', 5, 'Generador de Funciones', 'Rigol DG1022', 'DIG-RIG-M5-003', 'operativo'),
('digital', 6, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'DIG-TEK-M6-001', 'operativo'),
('digital', 6, 'Fuente de Poder DC', 'BK Precision 1672', 'DIG-BKP-M6-002', 'operativo'),
('digital', 6, 'Generador de Funciones', 'Rigol DG1022', 'DIG-RIG-M6-003', 'operativo'),
('digital', 7, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'DIG-TEK-M7-001', 'operativo'),
('digital', 7, 'Fuente de Poder DC', 'BK Precision 1672', 'DIG-BKP-M7-002', 'operativo'),
('digital', 7, 'Generador de Funciones', 'Rigol DG1022', 'DIG-RIG-M7-003', 'operativo'),
('digital', 8, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'DIG-TEK-M8-001', 'operativo'),
('digital', 8, 'Fuente de Poder DC', 'BK Precision 1672', 'DIG-BKP-M8-002', 'operativo'),
('digital', 8, 'Generador de Funciones', 'Rigol DG1022', 'DIG-RIG-M8-003', 'operativo'),

-- LABORATORIO DE ELECTRÓNICA DE POTENCIA (8 mesas)
('potencia', 1, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'POT-TEK-M1-001', 'operativo'),
('potencia', 1, 'Fuente de Poder DC', 'BK Precision 1672', 'POT-BKP-M1-002', 'operativo'),
('potencia', 1, 'Generador de Funciones', 'Rigol DG1022', 'POT-RIG-M1-003', 'operativo'),
('potencia', 2, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'POT-TEK-M2-001', 'operativo'),
('potencia', 2, 'Fuente de Poder DC', 'BK Precision 1672', 'POT-BKP-M2-002', 'operativo'),
('potencia', 2, 'Generador de Funciones', 'Rigol DG1022', 'POT-RIG-M2-003', 'operativo'),
('potencia', 3, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'POT-TEK-M3-001', 'operativo'),
('potencia', 3, 'Fuente de Poder DC', 'BK Precision 1672', 'POT-BKP-M3-002', 'operativo'),
('potencia', 3, 'Generador de Funciones', 'Rigol DG1022', 'POT-RIG-M3-003', 'operativo'),
('potencia', 4, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'POT-TEK-M4-001', 'operativo'),
('potencia', 4, 'Fuente de Poder DC', 'BK Precision 1672', 'POT-BKP-M4-002', 'operativo'),
('potencia', 4, 'Generador de Funciones', 'Rigol DG1022', 'POT-RIG-M4-003', 'operativo'),
('potencia', 5, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'POT-TEK-M5-001', 'operativo'),
('potencia', 5, 'Fuente de Poder DC', 'BK Precision 1672', 'POT-BKP-M5-002', 'operativo'),
('potencia', 5, 'Generador de Funciones', 'Rigol DG1022', 'POT-RIG-M5-003', 'operativo'),
('potencia', 6, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'POT-TEK-M6-001', 'operativo'),
('potencia', 6, 'Fuente de Poder DC', 'BK Precision 1672', 'POT-BKP-M6-002', 'operativo'),
('potencia', 6, 'Generador de Funciones', 'Rigol DG1022', 'POT-RIG-M6-003', 'operativo'),
('potencia', 7, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'POT-TEK-M7-001', 'operativo'),
('potencia', 7, 'Fuente de Poder DC', 'BK Precision 1672', 'POT-BKP-M7-002', 'operativo'),
('potencia', 7, 'Generador de Funciones', 'Rigol DG1022', 'POT-RIG-M7-003', 'operativo'),
('potencia', 8, 'Osciloscopio Digital', 'Tektronix TBS1052B', 'POT-TEK-M8-001', 'operativo'),
('potencia', 8, 'Fuente de Poder DC', 'BK Precision 1672', 'POT-BKP-M8-002', 'operativo'),
('potencia', 8, 'Generador de Funciones', 'Rigol DG1022', 'POT-RIG-M8-003', 'operativo');

-- 12. Comprobación rápida
SHOW TABLES;
SELECT * FROM materiales;
SELECT laboratorio, COUNT(*) AS total_equipos FROM equipos_mesa GROUP BY laboratorio;
 