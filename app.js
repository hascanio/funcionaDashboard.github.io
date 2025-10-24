// Espera a que toda la página HTML esté cargada
document.addEventListener('DOMContentLoaded', () => {

    const container = document.getElementById('dashboard-container');
    const estadoGeneral = document.getElementById('conexion-general');
    let dispositivosConectados = 0;
    let totalDispositivos = 0;

    // 1. Cargar la configuración
    fetch('config.json')
        .then(response => response.json())
        .then(config => {
            totalDispositivos = config.dispositivos.length;
            if (totalDispositivos === 0) {
                estadoGeneral.className = 'conectado';
                estadoGeneral.title = 'Sin dispositivos configurados';
                return;
            }
            // 2. Por cada dispositivo en el config, crear una tarjeta
            config.dispositivos.forEach(device => {
                crearTarjetaDispositivo(device);
            });
            actualizarEstadoGeneral(); // Inicializa en amarillo
        })
        .catch(error => {
            console.error('¡Error al cargar config.json!', error);
            container.innerHTML = '<h2>Error al cargar configuración. Revisa el archivo `config.json` y que estés en un servidor local.</h2>';
            estadoGeneral.className = 'error';
            estadoGeneral.title = 'Error de configuración';
        });

    /**
     * Crea la tarjeta HTML y lanza la conexión WebSocket para un dispositivo
     */
    function crearTarjetaDispositivo(device) {
        // Crear el elemento HTML de la tarjeta
        const card = document.createElement('div');
        card.className = 'device-card';
        card.id = device.id; // Asignamos el ID único

        // Crear el contenido base (título)
        // El estado se llenará dinámicamente
        card.innerHTML = `
            <h3>${device.nombre}</h3>
            <div id="${device.id}-contenido">
                <p class="status conectando">Conectando...</p>
            </div>
        `;

        // 3. Añadir la tarjeta al 'container'
        container.appendChild(card);

        // 4. Iniciar la conexión WebSocket para este dispositivo
        conectarWebSocket(device, card);
    }

    /**
     * Maneja la conexión WebSocket de un solo dispositivo
     */
    function conectarWebSocket(device, card) {
        const contenido = document.getElementById(`${device.id}-contenido`);
        let ws;
        let conectado = false; // Flag para manejar reconexiones

        function conectar() {
            try {
                ws = new WebSocket(device.url);

                // --- MANEJADORES DE EVENTOS DEL WEBSOCKET ---

                // A. Cuando se abre la conexión
                ws.onopen = () => {
                    console.log(`Conectado a: ${device.nombre}`);
                    if (!conectado) { // Solo en la primera conexión
                        conectado = true;
                        dispositivosConectados++;
                    }
                    
                    // Renderizar la UI específica para el tipo de dispositivo
                    if (device.tipo === 'calentador_complejo') {
                        renderizarCalentador(device, contenido, ws, true); 
                    } else if (device.tipo === 'switch') {
                        renderizarSwitch(device, contenido, ws, true);
                    } else {
                        // Para sensores simples
                        contenido.innerHTML = '<p class="status conectado">Conectado</p>';
                    }
                    actualizarEstadoGeneral();
                };

                // B. Cuando se recibe un mensaje
                ws.onmessage = (event) => {
                    // console.log(`Mensaje de ${device.nombre}: ${event.data}`);
                    // Renderizar el mensaje según el TIPO de dispositivo
                    renderizarMensaje(device, contenido, event.data);
                };

                // C. Cuando se cierra la conexión
                ws.onclose = () => {
                    console.log(`Desconectado de: ${device.nombre}`);
                    if (conectado) { // Si ESTABA conectado
                        conectado = false;
                        dispositivosConectados--;
                    }
                    
                    // Mostrar estado desconectado
                    if (device.tipo === 'calentador_complejo') {
                        renderizarCalentador(device, contenido, ws, false);
                    } else if (device.tipo === 'switch') {
                        renderizarSwitch(device, contenido, ws, false);
                    } else {
                        contenido.innerHTML = '<p class="status desconectado">Desconectado. Reconectando...</p>';
                    }
                    
                    actualizarEstadoGeneral();
                    
                    // **MEJORA: Reconexión Automática**
                    // Intentar reconectar después de 3 segundos
                    setTimeout(conectar, 3000);
                };

                // D. Cuando ocurre un error
                ws.onerror = (error) => {
                    console.error(`Error en WebSocket ${device.nombre}:`, error);
                    // ws.close() se disparará automáticamente, lo que activará 'onclose' y la reconexión
                };

            } catch (error) {
                console.error('Error al intentar conectar:', error);
                contenido.innerHTML = '<p class="status desconectado">URL de WS inválida</p>';
                if (conectado) {
                    conectado = false;
                    dispositivosConectados--;
                }
                actualizarEstadoGeneral();
                 // Intentar reconectar de todas formas
                 setTimeout(conectar, 3000);
            }
        }

        conectar(); // Iniciar la primera conexión
    }

    /**
     * Dibuja el contenido de la tarjeta según el mensaje recibido
     */
    function renderizarMensaje(device, contenido, data) {
        
        // Primero, intentamos interpretar la data como JSON
        let datosJson = null;
        try {
            datosJson = JSON.parse(data);
        } catch (e) {
            // No era JSON, lo tratamos como texto simple
        }

        // Ahora, decidimos qué dibujar según el TIPO de dispositivo
        switch (device.tipo) {
            
            // --- NUEVO CASO PARA TU CALENTADOR ---
            case 'calentador_complejo':
                const infoDiv = document.getElementById(`${device.id}-info`);
                if (!infoDiv) return; // Salir si la UI (botones, etc.) aún no se ha dibujado

                if (datosJson) {
                    // ¡Éxito! Tenemos JSON. Vamos a construir el HTML
                    
                    // Convertimos 'true/false' a texto legible
                    const estadoRele = datosJson.rele ? 'Encendido' : 'Apagado';
                    const estadoBloqueo = datosJson.bloqueo ? 'BLOQUEADO (Sobrecalentado)' : 'Operativo';
                    const estadoMqtt = datosJson.mqtt ? 'Conectado' : 'Desconectado';
                    
                    // Clases de CSS para los colores
                    const colorRele = datosJson.rele ? 'conectado' : 'desconectado';
                    const colorBloqueo = datosJson.bloqueo ? 'desconectado' : 'conectado';
                    const colorMqtt = datosJson.mqtt ? 'conectado' : 'desconectado';

                    // Actualizamos solo el div de información
                    infoDiv.innerHTML = `
                        <p class="status ${colorRele}">Relé: <strong>${estadoRele}</strong></p>
                        <p class="status">Temp: <strong>${datosJson.temp} °C</strong></p>
                        <p class="status ${colorBloqueo}">Seguridad: <strong>${estadoBloqueo}</strong></p>
                        <p class="status-small ${colorMqtt}">MQTT: ${estadoMqtt}</p>
                    `;

                } else if (data.includes("Conectado al Calentador")) {
                     infoDiv.innerHTML = '<p class="status conectado">Conectado</p>';
                } else {
                    // Recibimos algo, pero no fue el JSON esperado
                    infoDiv.innerHTML = `<p class="status conectando">Recibiendo datos... (${data})</p>`;
                }
                break;

            // --- CASOS ANTIGUOS (para otros dispositivos) ---
            case 'sensor_texto':
                contenido.innerHTML = `<p class="status">${data}</p>`;
                break;
            case 'sensor_valor':
                contenido.innerHTML = `<p class="status">${data} ${device.unidad || ''}</p>`;
                break;
            case 'switch':
                // Para un switch, asumimos que el mensaje es su estado actual (ej. "ON" o "OFF")
                // Mantenemos los botones, solo actualizamos un texto de estado
                const statusP = contenido.querySelector('.switch-status');
                if (statusP) {
                    statusP.textContent = `Estado: ${data}`;
                }
                break;
            default:
                contenido.innerHTML = `<p class="status">${data}</p>`;
        }
    }

    /**
     * Dibuja los botones para un dispositivo de tipo 'calentador_complejo'
     */
    function renderizarCalentador(device, contenido, ws, conectado) {
        if (!conectado) {
            contenido.innerHTML = '<p class="status desconectado">Desconectado. Reconectando...</p>';
            return;
        }

        // Dibujamos el botón de Toggle y el área de información
        contenido.innerHTML = `
            <div class="switch-controls">
                <button class="btn-toggle">Toggle Encendido/Apagado</button>
            </div>
            <hr>
            <div id="${device.id}-info">
                 <p class="status conectando">Esperando datos...</p>
            </div>
        `;
        
        // Estilo simple para el botón
        const btn = contenido.querySelector('.btn-toggle');
        btn.style.backgroundColor = '#007bff';
        btn.style.color = 'white';
        btn.style.width = '100%';
        btn.style.padding = '10px';
        btn.style.border = 'none';
        btn.style.borderRadius = '5px';
        btn.style.cursor = 'pointer';

        // Añadir lógica al botón
        btn.addEventListener('click', () => {
            if (ws && ws.readyState === WebSocket.OPEN) {
                console.log(`Enviando "toggle" a ${device.nombre}`);
                ws.send("toggle");
            } else {
                console.log('WebSocket no está abierto. No se envió el comando.');
            }
        });
    }

    /**
     * Dibuja los botones para un dispositivo de tipo 'switch' (para futuro uso)
     */
    function renderizarSwitch(device, contenido, ws, conectado) {
        if (!conectado) {
            contenido.innerHTML = '<p class="status desconectado">Desconectado. Reconectando...</p>';
            return;
        }

        contenido.innerHTML = `
            <div class="switch-controls">
                <button class="btn-on">ON</button>
                <button class="btn-off">OFF</button>
            </div>
            <p class="switch-status">Estado: Desconocido</p>
        `;

        // Añadir lógica a los botones
        contenido.querySelector('.btn-on').addEventListener('click', () => {
            if (ws && ws.readyState === WebSocket.OPEN) {
                console.log(`Enviando ${device.comando_on} a ${device.nombre}`);
                ws.send(device.comando_on);
            }
        });

        contenido.querySelector('.btn-off').addEventListener('click', () => {
             if (ws && ws.readyState === WebSocket.OPEN) {
                console.log(`Enviando ${device.comando_off} a ${device.nombre}`);
                ws.send(device.comando_off);
            }
        });
    }


    /**
     * Actualiza el círculo de estado general en el H1
     */
    function actualizarEstadoGeneral() {
        if (totalDispositivos === 0) return; // No hacer nada si no hay dispositivos

        if (dispositivosConectados === totalDispositivos) {
            estadoGeneral.className = 'conectado';
            estadoGeneral.title = 'Todos los dispositivos conectados';
        } else if (dispositivosConectados > 0) {
            estadoGeneral.className = 'error'; // Parcialmente conectado es un error
            estadoGeneral.title = `Error: ${dispositivosConectados} de ${totalDispositivos} conectados`;
        } else {
            estadoGeneral.className = 'conectando'; // Amarillo si está conectando o todo desconectado
            estadoGeneral.title = 'Conectando dispositivos...';
        }
    }

}); // Fin del 'DOMContentLoaded'