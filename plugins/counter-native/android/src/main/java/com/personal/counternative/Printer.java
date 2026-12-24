package com.personal.counternative;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;

/** One Bluetooth job at a time, shared by the app's buttons and the background service. */
@SuppressLint("MissingPermission")
final class Printer {
    /** Nothing was sent, so printing again is safe. */
    static final class NotReached extends IOException {
        NotReached(Throwable cause) { super("Printer not reached", cause); }
    }

    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    private static BluetoothSocket connect(BluetoothAdapter bt, String address) throws NotReached {
        BluetoothSocket socket = null;
        try {
            BluetoothDevice device = bt.getRemoteDevice(address);
            try {
                socket = device.createRfcommSocketToServiceRecord(SPP);
                socket.connect();
            } catch (IOException first) {
                close(socket);
                socket = device.createInsecureRfcommSocketToServiceRecord(SPP);
                socket.connect();
            }
            return socket;
        } catch (Exception e) {
            close(socket);
            throw new NotReached(e);
        }
    }

    private static void close(BluetoothSocket socket) {
        try { if (socket != null) socket.close(); } catch (IOException ignored) { }
    }

    static synchronized void ping(BluetoothAdapter bt, String address) throws IOException {
        close(connect(bt, address));
    }

    static synchronized void print(BluetoothAdapter bt, String address, byte[] data) throws IOException, InterruptedException {
        BluetoothSocket socket = connect(bt, address);
        try {
            OutputStream out = socket.getOutputStream();
            for (int i = 0; i < data.length; i += 512) {
                out.write(data, i, Math.min(512, data.length - i));
                out.flush();
                Thread.sleep(40);
            }
            out.write(new byte[] { 0x1d, 0x56, 0x42, 0x00 });   // cut; printers without a cutter skip it
            out.flush();
            Thread.sleep(800);   // closing too soon loses the end of the receipt
        } finally {
            close(socket);
        }
    }
}
