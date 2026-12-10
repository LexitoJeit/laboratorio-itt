# ⚡ Sistema de Gestión y Control de Laboratorios de Electrónica · ITT

Plataforma web integral desarrollada para administrar el inventario de caseta, los vales de préstamo, el estado de las mesas y la bitácora de mantenimiento de los laboratorios de **Electrónica Analógica**, **Electrónica Digital** y **Electrónica de Potencia** del **Tecnológico Nacional de México Campus Tijuana (ITT)**.

---

## 🎯 Propuesta de Valor

Diseñado para eliminar las bitácoras en papel y los tiempos muertos en caseta:
- **Para Estudiantes:** Consulta en tiempo real de stock disponible antes de acudir a ventanilla, descarga directa de hojas de datos (datasheets) y manuales en PDF, envío de solicitudes previas de material por laboratorio y reporte rápido de fallas en equipos de mesa.
- **Para Encargados de Caseta (Administradores):** Control centralizado para aprobar o rechazar solicitudes en segundos, descuento y reintegro transaccional automático de inventario, actualización masiva mediante Excel (`.xlsx`) y trazabilidad técnica del estado de las 24 mesas de trabajo.

---

## 🚀 Características Principales

- **Control de Acceso y Roles (`usuarios`):** Registro exclusivo para alumnos y promoción controlada de administradores directamente desde MySQL (`rol = 'administrador'`), con contraseñas encriptadas mediante `bcrypt` y manejo de sesiones HTTP seguras (`express-session`).
- **Caseta e Inventario (`materiales`):** Búsqueda instantánea por nombre y filtrado por categoría (*instrumento, puntas, herramienta, componente*), control de stock en tiempo real, diferenciación automática entre material de devolución y consumible, carga/descarga de **Datasheets en PDF** e **importación/exportación masiva en Excel (`.xlsx`)** sincronizada a la zona horaria de Tijuana (`America/Tijuana`).
- **Vales de Préstamo y Solicitudes Previas (`prestamos` y `detalle_prestamo`):** Los estudiantes arman su solicitud previa indicando el laboratorio destino (`analogica`, `digital`, `potencia`). El encargado aprueba o rechaza en ventanilla —o genera vales directos— con actualización transaccional del inventario y control de devoluciones.
- **Estaciones Fijas por Laboratorio y Mantenimiento (`equipos_mesa` y `mantenimientos`):** Visualización de las **8 mesas por sala** (Analógica, Digital y Potencia) con el estado operativo de cada equipo (*Operativo*, *En Revisión*, *Fuera de Servicio*), carga de manuales técnicos en PDF por equipo y bitácora de fallas que actualiza el estado del equipo automáticamente al reportarse y al resolverse.

---

## 🛠️ Tecnologías Utilizadas

- **Backend:** Node.js, Express, `express-session`, `bcrypt`
- **Base de Datos:** MySQL 8 (`mysql2` con soporte de transacciones y `allowPublicKeyRetrieval`)
- **Gestión de Archivos:** `multer` (subida de PDF y Excel) y `exceljs` (lectura/escritura `.xlsx`)
- **Frontend:** HTML5, CSS3 personalizado y JavaScript vanilla (Fetch API)

**Comandos de instalación de dependencias en terminal:**
```bash
npm install express mysql2 express-session bcrypt dotenv multer exceljs
npm install --save-dev nodemon
```

---

## 📂 Estructura del Proyecto

```text
laboratorio-itt/
├── public/
│   ├── uploads/
│   │   ├── datasheets/       # Hojas de datos en PDF de los materiales
│   │   └── manuales/         # Manuales técnicos en PDF de equipos de mesa
│   ├── app.js                # Lógica del panel principal y peticiones Fetch API
│   ├── index.html            # Interfaz unificada con pestañas por módulo
│   ├── login.html            # Inicio de sesión
│   ├── registro.html         # Registro exclusivo para estudiantes
│   └── styles.css            # Estilos personalizados (tema azul institucional)
├── Mysql_laboratorio_itt.sql # Script completo de creación de BD, tablas y datos semilla
├── server.js                 # Servidor Express, sesiones, roles y endpoints REST
├── package.json              # Dependencias y scripts del proyecto
├── .gitignore                # Exclusión de node_modules y archivos temporales
└── .env                      # Variables de entorno (plantilla de configuración)
```

---

## 🗄️ Modelo de Base de Datos (`laboratorio_electronica_itt`)

| Tabla | Descripción |
| :--- | :--- |
| `usuarios` | Almacena estudiantes y encargados (`rol`: `estudiante` / `administrador`) con contraseñas encriptadas (`bcrypt`). |
| `materiales` | Catálogo de caseta con stock total/disponible, bandera `es_consumible`, ruta de datasheet PDF y marca de tiempo de importación Excel. |
| `prestamos` | Encabezado de vales y solicitudes previas (`pendiente`, `activo`, `devuelto`, `rechazado`) vinculados al laboratorio destino. |
| `detalle_prestamo` | Relación N:M entre vales y materiales solicitados, indicando cantidades y estado de devolución individual. |
| `equipos_mesa` | Inventario fijo distribuido en las 8 mesas de cada sala (`analogica`, `digital`, `potencia`) con estado operativo y manual PDF. |
| `mantenimientos` | Bitácora técnica de reportes de falla levantados por usuarios y resoluciones registradas por administradores. |

---

## 🔌 Endpoints Principales de la API REST

| Método | Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/registro` | Público | Crea una nueva cuenta con rol `estudiante`. |
| `POST` | `/api/login` / `/api/logout` | Público / Sesión | Inicia o cierra la sesión del usuario. |
| `GET` | `/api/materiales` | Autenticado | Lista y filtra materiales por nombre y categoría. |
| `POST` / `PUT` / `DELETE` | `/api/materiales` | Administrador | Registra, actualiza stock/PDF o elimina materiales. |
| `GET` / `POST` | `/api/materiales/excel` | Administrador | Exporta o importa el inventario completo en `.xlsx`. |
| `GET` | `/api/prestamos` | Autenticado | Lista vales propios (estudiante) o todos los vales (admin). |
| `POST` | `/api/prestamos/solicitar` | Autenticado | Envía una solicitud previa de préstamo en estado `pendiente`. |
| `PUT` | `/api/prestamos/:id/aprobar` | Administrador | Aprueba solicitud pendiente y descuenta el inventario. |
| `PUT` | `/api/prestamos/:id/rechazar` | Administrador | Rechaza una solicitud pendiente sin afectar stock. |
| `POST` | `/api/prestamos` | Administrador | Registra un préstamo directo en ventanilla. |
| `PUT` | `/api/prestamos/:id/devolver` | Administrador | Marca un vale como devuelto y reintegra el stock. |
| `GET` | `/api/equipos` | Autenticado | Consulta los equipos fijos de las 8 mesas por laboratorio. |
| `PUT` / `POST` | `/api/equipos/:id/estado` \| `/manual` | Administrador | Cambia el estado operativo o sube manual PDF del equipo. |
| `GET` / `POST` | `/api/mantenimientos` | Autenticado | Consulta bitácora o levanta nuevo reporte de falla. |
| `PUT` | `/api/mantenimientos/:id` | Administrador | Marca un reporte como `resuelto` y reactiva el equipo. |

---

## ⚙️ Instalación y Ejecución Local

### 1. Clonar el repositorio e instalar dependencias
Abre una terminal en VS Code o en tu sistema y ejecuta:

```bash
git clone https://github.com/LexitoJeit/laboratorio-itt.git
cd laboratorio-itt
npm install
```

*(Si se instala desde cero sin `package.json`, ejecuta):*
```bash
npm install express mysql2 express-session bcrypt dotenv multer exceljs
npm install --save-dev nodemon
```

### 2. Configurar la base de datos en MySQL Workbench
1. Abre **MySQL Workbench** y conéctate a tu servidor local (`localhost`).
2. Abre el archivo `Mysql_laboratorio_itt.sql` y ejecútalo completo (`Ctrl + Shift + Enter`) para crear la base `laboratorio_electronica_itt`, sus 6 tablas y los datos iniciales.

### 3. Configurar el archivo `.env` en la raíz del proyecto
Edita el archivo `.env` con tus credenciales locales de MySQL:

```env
DB_HOST=localhost
DB_USER=usuario
DB_PASSWORD=tu_contraseña_mysql
DB_NAME=laboratorio_electronica_itt
SESSION_SECRET=una_clave_secreta_larga
```

### 4. Iniciar el servidor
En la terminal, dentro de la carpeta `laboratorio-itt`, ejecuta:

```bash
npm run dev
```
*(O en modo estándar sin reinicio automático:)*
```bash
node server.js
```

Cuando aparezca en consola:
```text
Servidor corriendo en http://localhost:3000
Conectado a MySQL: laboratorio_electronica_itt
```
Abre **`http://localhost:3000/login.html`** en tu navegador.

### 5. Activar una cuenta como Administrador (opcional)
1. Registra un usuario desde `http://localhost:3000/registro.html`.
2. En **MySQL Workbench**, ejecuta:
   ```sql
   USE laboratorio_electronica_itt;
   UPDATE usuarios SET rol = 'administrador' WHERE matricula_o_nomina = 'TU_MATRICULA';
   ```
3. Cierra sesión en la página web y vuelve a iniciar sesión para acceder al panel completo de caseta.

---

## 👨‍💻 Autor

- **Axel Coria Estrada** — Ingeniería Biomédica · Tecnológico Nacional de México Campus Tijuana (ITT)
