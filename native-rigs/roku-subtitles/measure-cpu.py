import argparse
import csv
import json
import os
from pathlib import Path
import socket
import threading
import time
import urllib.request
import xml.etree.ElementTree as ET


def collect_log(host, output, stop):
    try:
        with socket.create_connection((host, 8085), timeout=5) as connection:
            connection.settimeout(0.5)
            with (output / 'device.log').open('w') as log:
                while not stop.is_set():
                    try:
                        data = connection.recv(65536)
                        if not data:
                            return
                        log.write(data.decode(errors='replace'))
                        log.flush()
                    except socket.timeout:
                        pass
    except OSError as error:
        (output / 'log-error.txt').write_text(str(error))


def main():
    parser = argparse.ArgumentParser(description='Record Roku app CPU samples while exercising this subtitle rig with the remote.')
    parser.add_argument('--seconds', type=float, default=60)
    parser.add_argument('--window', type=float, default=0.25)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    host = os.environ['ROKU_IP']
    args.output.mkdir(parents=True, exist_ok=True)
    started = time.time()
    stop = threading.Event()
    logger = threading.Thread(target=collect_log, args=(host, args.output, stop), daemon=True)
    logger.start()
    rows = []
    errors = []
    url = f'http://{host}:8060/query/chanperf?duration-seconds={args.window}'
    try:
        while time.time() - started < args.seconds:
            requested = time.time()
            try:
                with urllib.request.urlopen(url, timeout=5) as response:
                    root = ET.fromstring(response.read())
                plugin = root.find('plugin')
                if plugin is None or plugin.findtext('id') != 'dev':
                    raise ValueError('The subtitle rig is not the foreground sideloaded app')
                cpu = plugin.find('cpu-percent')
                if cpu is None:
                    raise ValueError('CPU counters unavailable for the requested sampling window')
                user = float(cpu.findtext('user'))
                system = float(cpu.findtext('sys'))
                rows.append({
                    'timestamp_ms': int(root.findtext('timestamp')),
                    'host_received_ms': round(time.time() * 1000),
                    'request_ms': round((time.time() - requested) * 1000),
                    'window_seconds': float(cpu.findtext('duration-seconds')),
                    'cpu_total_percent': user + system,
                    'cpu_user_percent': user,
                    'cpu_sys_percent': system,
                    'resident_bytes': int(plugin.findtext('memory/res', '0')),
                    'utime': int(plugin.findtext('proc-stat/utime', '0')),
                    'stime': int(plugin.findtext('proc-stat/stime', '0')),
                    'clk_tck': int(plugin.findtext('proc-stat/clk-tck', '0')),
                    'process_start': plugin.findtext('proc-stat/starttime', ''),
                })
            except (OSError, ValueError, ET.ParseError) as error:
                errors.append({'host_ms': round(time.time() * 1000), 'error': str(error)})
                time.sleep(0.25)
    except KeyboardInterrupt:
        pass
    finally:
        stop.set()
        logger.join(timeout=2)
    (args.output / 'cpu.json').write_text(json.dumps({'started_host_ms': round(started * 1000), 'window_seconds': args.window, 'samples': rows, 'errors': errors}, indent=2))
    if rows:
        with (args.output / 'cpu.csv').open('w', newline='') as file:
            writer = csv.DictWriter(file, fieldnames=rows[0].keys())
            writer.writeheader()
            writer.writerows(rows)
        print(f'{len(rows)} samples; app CPU mean {sum(row["cpu_total_percent"] for row in rows) / len(rows):.1f}%; sampled peak {max(row["cpu_total_percent"] for row in rows):.1f}%')
    print(f'Saved to {args.output}; {len(errors)} sample errors')


if __name__ == '__main__':
    main()
