let usuarioActual = null;
let materialesCache = [];
let carritoPrestamo = [];

const nombresLab = {
    analogica: 'Analógica',
    digital: 'Digital',
    potencia: 'Potencia'
};

function mostrarAlerta(texto, tipo = 'ok') {
    const box = document.getElementById('alertaGlobal');
    box.textContent = texto;
    box.className = `msg-box ${tipo === 'error' ? 'msg-error' : 'msg-ok'}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => box.classList.add('oculto'), 4500);
}

// ============================================================================
// INICIALIZACIÓN Y SESIÓN
// ============================================================================
async function iniciar() {
    const res = await fetch('/api/sesion');
    if (!res.ok) {
        window.location.href = '/login.html';
        return;
    }
    const data = await res.json();
    usuarioActual = data.usuario;

    document.getElementById('infoUsuario').textContent = `${usuarioActual.nombre} (${usuarioActual.matricula_o_nomina})`;
    const badge = document.getElementById('badgeRol');
    badge.textContent = usuarioActual.rol;
    badge.classList.add(`rol-${usuarioActual.rol}`);

    if (usuarioActual.rol === 'administrador') {
        document.querySelectorAll('.solo-admin').forEach(el => el.classList.remove('oculto'));
        document.getElementById('tituloFormPrestamo').textContent = '📝 Nuevo Vale Directo en Ventanilla';
        document.getElementById('btnSubmitPrestamo').textContent = 'Autorizar y Registrar Préstamo';
        document.getElementById('prestMatricula').required = true;
    }

    configurarTabs();
    await cargarMateriales();
    await cargarUltimaImportacion();
    await cargarPrestamos();
    await cargarMesas('analogica');
    await cargarEquiposSelectorMant('analogica');
    await cargarMantenimientos();
}

function configurarTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('oculto'));
            btn.classList.add('active');
            document.getElementById(btn.dataset.tab).classList.remove('oculto');
        });
    });

    document.getElementById('btnLogout').addEventListener('click', async () => {
        await fetch('/api/logout', { method: 'POST' });
        window.location.href = '/login.html';
    });
}

// ============================================================================
// 1. MATERIALES DE CASETA + EXCEL + PDF
// ============================================================================
async function cargarMateriales() {
    const q = document.getElementById('buscarMaterial').value;
    const cat = document.getElementById('filtroCategoria').value;
    const res = await fetch(`/api/materiales?q=${encodeURIComponent(q)}&categoria=${encodeURIComponent(cat)}`);
    materialesCache = await res.json();

    const tbody = document.getElementById('tablaMateriales');
    const selectPrest = document.getElementById('prestSelectMaterial');
    tbody.innerHTML = '';
    selectPrest.innerHTML = '';

    materialesCache.forEach(m => {
        const tr = document.createElement('tr');
        const linkPdf = m.ruta_datasheet_pdf
            ? `<a href="${m.ruta_datasheet_pdf}" target="_blank" class="btn btn-accent btn-sm">📄 Ver PDF</a>`
            : `<span style="color:#94a3b8;">Sin PDF</span>`;

        const tipoBadge = m.es_consumible
            ? `<span class="badge st-consumible">Consumible</span>`
            : `<span class="badge st-reutilizable">Devolución</span>`;

        let colAdmin = '';
        if (usuarioActual.rol === 'administrador') {
            colAdmin = `
                <td style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
                    <button class="btn btn-ok btn-sm" onclick="sumarStock(${m.id_material}, '${m.nombre}', '${m.categoria}', ${m.stock_total}, ${m.stock_disponible}, ${m.es_consumible})">+1 Stock</button>
                    <label class="btn btn-accent btn-sm" style="cursor:pointer; margin:0;">
                        Subir PDF <input type="file" accept="application/pdf" hidden onchange="subirDatasheetMaterial(${m.id_material}, '${m.nombre}', '${m.categoria}', ${m.stock_total}, ${m.stock_disponible}, ${m.es_consumible}, this.files[0])">
                    </label>
                    <button class="btn btn-danger btn-sm" onclick="eliminarMaterial(${m.id_material})">Eliminar</button>
                </td>
            `;
        }

        tr.innerHTML = `
            <td><strong>${m.nombre}</strong></td>
            <td style="text-transform:capitalize;">${m.categoria}</td>
            <td>${tipoBadge}</td>
            <td><strong>${m.stock_disponible}</strong> / ${m.stock_total}</td>
            <td>${linkPdf}</td>
            ${colAdmin}
        `;
        tbody.appendChild(tr);

        if (m.stock_disponible > 0) {
            const opt = document.createElement('option');
            opt.value = m.id_material;
            opt.textContent = `${m.nombre} (Disp: ${m.stock_disponible})`;
            selectPrest.appendChild(opt);
        }
    });
}

document.getElementById('buscarMaterial').addEventListener('input', cargarMateriales);
document.getElementById('filtroCategoria').addEventListener('change', cargarMateriales);

document.getElementById('formMaterial').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append('nombre', document.getElementById('matNombre').value);
    fd.append('categoria', document.getElementById('matCategoria').value);
    fd.append('stock_total', document.getElementById('matStock').value);
    fd.append('es_consumible', document.getElementById('matConsumible').checked);
    const pdf = document.getElementById('matPdf').files[0];
    if (pdf) fd.append('datasheet', pdf);

    const res = await fetch('/api/materiales', { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta(data.mensaje, 'ok');
        e.target.reset();
        await cargarMateriales();
    } else {
        mostrarAlerta(data.error, 'error');
    }
});

async function sumarStock(id, nombre, categoria, total, disp, cons) {
    const fd = new FormData();
    fd.append('nombre', nombre);
    fd.append('categoria', categoria);
    fd.append('stock_total', total + 1);
    fd.append('stock_disponible', disp + 1);
    fd.append('es_consumible', cons ? '1' : '0');

    const res = await fetch(`/api/materiales/${id}`, { method: 'PUT', body: fd });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta('Stock incrementado (+1).', 'ok');
        await cargarMateriales();
    } else {
        mostrarAlerta(data.error, 'error');
    }
}

async function subirDatasheetMaterial(id, nombre, categoria, total, disp, cons, archivo) {
    if (!archivo) return;
    const fd = new FormData();
    fd.append('nombre', nombre);
    fd.append('categoria', categoria);
    fd.append('stock_total', total);
    fd.append('stock_disponible', disp);
    fd.append('es_consumible', cons ? '1' : '0');
    fd.append('datasheet', archivo);

    const res = await fetch(`/api/materiales/${id}`, { method: 'PUT', body: fd });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta('Datasheet PDF cargado correctamente.', 'ok');
        await cargarMateriales();
    } else {
        mostrarAlerta(data.error, 'error');
    }
}

async function eliminarMaterial(id) {
    if (!confirm('¿Eliminar este material del inventario?')) return;
    const res = await fetch(`/api/materiales/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta(data.mensaje, 'ok');
        await cargarMateriales();
    } else {
        mostrarAlerta(data.error, 'error');
    }
}

document.getElementById('formExcel').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append('archivo', document.getElementById('archivoExcel').files[0]);

    const res = await fetch('/api/materiales/excel', { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta(data.mensaje, 'ok');
        e.target.reset();
        await cargarMateriales();
        await cargarUltimaImportacion();
    } else {
        mostrarAlerta(data.error, 'error');
    }
});

async function cargarUltimaImportacion() {
    const res = await fetch('/api/materiales/ultima-importacion');
    const data = await res.json();
    const span = document.getElementById('textoUltimaImport');
    if (data.ultima) {
        const fechaTj = new Date(data.ultima).toLocaleString('es-MX', { timeZone: 'America/Tijuana' });
        span.textContent = `Última importación (Tijuana): ${fechaTj}`;
    } else {
        span.textContent = 'Sin importaciones previas';
    }
}

// ============================================================================
// 2. VALES DE PRÉSTAMO Y SOLICITUDES PREVIAS
// ============================================================================
document.getElementById('btnAgregarItem').addEventListener('click', () => {
    const sel = document.getElementById('prestSelectMaterial');
    const idMat = parseInt(sel.value, 10);
    const cant = parseInt(document.getElementById('prestCantidad').value, 10);
    if (!idMat || cant < 1) return;

    const mat = materialesCache.find(m => m.id_material === idMat);
    if (!mat || cant > mat.stock_disponible) {
        mostrarAlerta('Cantidad mayor al stock disponible.', 'error');
        return;
    }

    const existente = carritoPrestamo.find(i => i.id_material === idMat);
    if (existente) existente.cantidad += cant;
    else carritoPrestamo.push({ id_material: idMat, nombre: mat.nombre, cantidad: cant });

    renderCarrito();
});

function renderCarrito() {
    const box = document.getElementById('listaCarrito');
    if (carritoPrestamo.length === 0) {
        box.classList.add('oculto');
        return;
    }
    box.classList.remove('oculto');
    box.innerHTML = '<strong>Materiales en este vale:</strong> ' +
        carritoPrestamo.map((i, idx) => `${i.nombre} (x${i.cantidad}) <button type="button" class="btn btn-danger btn-sm" onclick="quitarItem(${idx})">x</button>`).join(' · ');
}

function quitarItem(idx) {
    carritoPrestamo.splice(idx, 1);
    renderCarrito();
}

document.getElementById('formPrestamo').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (carritoPrestamo.length === 0) {
        mostrarAlerta('Agrega al menos un material al vale.', 'error');
        return;
    }

    const esAdmin = usuarioActual.rol === 'administrador';
    const url = esAdmin ? '/api/prestamos' : '/api/prestamos/solicitar';
    const payload = {
        laboratorio: document.getElementById('prestLab').value,
        items: carritoPrestamo
    };
    if (esAdmin) payload.matricula_estudiante = document.getElementById('prestMatricula').value;

    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta(data.mensaje, 'ok');
        carritoPrestamo = [];
        renderCarrito();
        e.target.reset();
        await cargarMateriales();
        await cargarPrestamos();
    } else {
        mostrarAlerta(data.error, 'error');
    }
});

async function cargarPrestamos() {
    const res = await fetch('/api/prestamos');
    const lista = await res.json();
    const tbody = document.getElementById('tablaPrestamos');
    tbody.innerHTML = '';

    lista.forEach(p => {
        const itemsHtml = p.detalles.map(d => `${d.material} (x${d.cantidad})`).join('<br>');
        const fecha = new Date(p.fecha_prestamo).toLocaleString('es-MX', { timeZone: 'America/Tijuana' });
        let colAccion = '';
        if (usuarioActual.rol === 'administrador') {
            if (p.estado === 'pendiente') {
                colAccion = `<td>
                    <button class="btn btn-ok btn-sm" onclick="aprobarSolicitud(${p.id_prestamo})">Aprobar</button>
                    <button class="btn btn-danger btn-sm" onclick="rechazarSolicitud(${p.id_prestamo})">Rechazar</button>
                </td>`;
            } else if (p.estado === 'activo') {
                colAccion = `<td><button class="btn btn-ok btn-sm" onclick="devolverPrestamo(${p.id_prestamo})">Marcar Devuelto</button></td>`;
            } else {
                colAccion = `<td>—</td>`;
            }
        }

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>#${p.id_prestamo}</td>
            <td><strong>${nombresLab[p.laboratorio] || p.laboratorio}</strong></td>
            <td>${p.nombre_estudiante}<br><small>${p.matricula_o_nomina}</small></td>
            <td>${itemsHtml}</td>
            <td>${fecha}</td>
            <td><span class="badge st-${p.estado}">${p.estado}</span></td>
            ${colAccion}
        `;
        tbody.appendChild(tr);
    });
}

async function aprobarSolicitud(id) {
    const res = await fetch(`/api/prestamos/${id}/aprobar`, { method: 'PUT' });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta(data.mensaje, 'ok');
        await cargarMateriales();
        await cargarPrestamos();
    } else {
        mostrarAlerta(data.error, 'error');
    }
}

async function rechazarSolicitud(id) {
    const res = await fetch(`/api/prestamos/${id}/rechazar`, { method: 'PUT' });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta(data.mensaje, 'ok');
        await cargarPrestamos();
    } else {
        mostrarAlerta(data.error, 'error');
    }
}

async function devolverPrestamo(id) {
    const res = await fetch(`/api/prestamos/${id}/devolver`, { method: 'PUT' });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta(data.mensaje, 'ok');
        await cargarMateriales();
        await cargarPrestamos();
    } else {
        mostrarAlerta(data.error, 'error');
    }
}

// ============================================================================
// 3. MESAS POR LABORATORIO
// ============================================================================
document.getElementById('selectLabMesas').addEventListener('change', (e) => {
    cargarMesas(e.target.value);
});

async function cargarMesas(lab) {
    const res = await fetch(`/api/equipos?laboratorio=${encodeURIComponent(lab)}`);
    const equipos = await res.json();
    const cont = document.getElementById('contenedorMesas');
    cont.innerHTML = '';

    for (let mesa = 1; mesa <= 8; mesa++) {
        const eqMesa = equipos.filter(e => e.numero_mesa === mesa);
        const card = document.createElement('div');
        card.className = 'mesa-card';

        let html = `<h4>Mesa ${mesa} · Lab. ${nombresLab[lab]}</h4>`;
        eqMesa.forEach(eq => {
            const linkManual = eq.ruta_manual_pdf
                ? `<a href="${eq.ruta_manual_pdf}" target="_blank" style="font-size:0.78rem; color:#0284c7;">📄 Manual PDF</a>`
                : '';

            let controlesAdmin = '';
            if (usuarioActual.rol === 'administrador') {
                controlesAdmin = `
                    <div style="margin-top:6px; display:flex; gap:4px; flex-wrap:wrap;">
                        <select onchange="cambiarEstadoEquipo(${eq.id_equipo}, this.value)" style="padding:3px 6px; font-size:0.78rem;">
                            <option value="operativo" ${eq.estado === 'operativo' ? 'selected' : ''}>Operativo</option>
                            <option value="revision" ${eq.estado === 'revision' ? 'selected' : ''}>En Revisión</option>
                            <option value="fuera_de_servicio" ${eq.estado === 'fuera_de_servicio' ? 'selected' : ''}>Fuera de Servicio</option>
                        </select>
                        <label class="btn btn-accent btn-sm" style="cursor:pointer; margin:0;">
                            Subir PDF <input type="file" accept="application/pdf" hidden onchange="subirManualEquipo(${eq.id_equipo}, this.files[0])">
                        </label>
                    </div>
                `;
            }

            html += `
                <div class="equipo-item">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <strong>${eq.tipo_equipo}</strong>
                        <span class="badge st-${eq.estado}">${eq.estado.replaceAll('_', ' ')}</span>
                    </div>
                    <div style="color:#475569;">${eq.marca_modelo} · <small>${eq.numero_serie}</small></div>
                    ${linkManual}
                    ${controlesAdmin}
                </div>
            `;
        });
        card.innerHTML = html;
        cont.appendChild(card);
    }
}

async function cambiarEstadoEquipo(id, estado) {
    const res = await fetch(`/api/equipos/${id}/estado`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado })
    });
    const data = await res.json();
    if (res.ok) mostrarAlerta(data.mensaje, 'ok');
    else mostrarAlerta(data.error, 'error');
    await cargarMesas(document.getElementById('selectLabMesas').value);
}

async function subirManualEquipo(id, archivo) {
    if (!archivo) return;
    const fd = new FormData();
    fd.append('manual', archivo);
    const res = await fetch(`/api/equipos/${id}/manual`, { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta(data.mensaje, 'ok');
        await cargarMesas(document.getElementById('selectLabMesas').value);
    } else {
        mostrarAlerta(data.error, 'error');
    }
}

// ============================================================================
// 4. MANTENIMIENTO
// ============================================================================
document.getElementById('mantLab').addEventListener('change', (e) => {
    cargarEquiposSelectorMant(e.target.value);
});

async function cargarEquiposSelectorMant(lab) {
    const res = await fetch(`/api/equipos?laboratorio=${encodeURIComponent(lab)}`);
    const equipos = await res.json();
    const sel = document.getElementById('mantEquipo');
    sel.innerHTML = '';
    equipos.forEach(eq => {
        const opt = document.createElement('option');
        opt.value = eq.id_equipo;
        opt.textContent = `Mesa ${eq.numero_mesa} - ${eq.tipo_equipo} (${eq.numero_serie})`;
        sel.appendChild(opt);
    });
}

document.getElementById('formMantenimiento').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await fetch('/api/mantenimientos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            id_equipo: document.getElementById('mantEquipo').value,
            descripcion_falla: document.getElementById('mantFalla').value
        })
    });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta(data.mensaje, 'ok');
        document.getElementById('mantFalla').value = '';
        await cargarMantenimientos();
        await cargarMesas(document.getElementById('selectLabMesas').value);
    } else {
        mostrarAlerta(data.error, 'error');
    }
});

async function cargarMantenimientos() {
    const res = await fetch('/api/mantenimientos');
    const lista = await res.json();
    const tbody = document.getElementById('tablaMantenimientos');
    tbody.innerHTML = '';

    lista.forEach(m => {
        let colAdmin = '';
        if (usuarioActual.rol === 'administrador') {
            colAdmin = m.estado_reporte !== 'resuelto'
                ? `<td><button class="btn btn-ok btn-sm" onclick="resolverMantenimiento(${m.id_mantenimiento}, ${m.id_equipo})">Marcar Resuelto</button></td>`
                : `<td>${m.accion_realizada || 'Reparado'}</td>`;
        }

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${nombresLab[m.laboratorio]}</strong> · Mesa ${m.numero_mesa}</td>
            <td>${m.tipo_equipo}<br><small>${m.numero_serie}</small></td>
            <td>${m.descripcion_falla}</td>
            <td>${m.reportado_por}</td>
            <td><span class="badge st-${m.estado_reporte}">${m.estado_reporte.replaceAll('_', ' ')}</span></td>
            ${colAdmin}
        `;
        tbody.appendChild(tr);
    });
}

async function resolverMantenimiento(idMant, idEquipo) {
    const accion = prompt('Describe brevemente la reparación o acción realizada:', 'Calibración y revisión completada');
    if (accion === null) return;

    const res = await fetch(`/api/mantenimientos/${idMant}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            estado_reporte: 'resuelto',
            accion_realizada: accion,
            id_equipo: idEquipo
        })
    });
    const data = await res.json();
    if (res.ok) {
        mostrarAlerta(data.mensaje, 'ok');
        await cargarMantenimientos();
        await cargarMesas(document.getElementById('selectLabMesas').value);
    } else {
        mostrarAlerta(data.error, 'error');
    }
}

iniciar();