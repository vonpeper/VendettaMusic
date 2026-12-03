import os
import sys
import paramiko


def redeploy():
    host = os.environ.get("VPS_HOST")
    port = int(os.environ.get("VPS_PORT", "22"))
    username = os.environ.get("VPS_USER")
    password = os.environ.get("VPS_PASSWORD")
    key_filename = os.environ.get("VPS_SSH_KEY")
    image_tag = os.environ.get("IMAGE_TAG", "latest")

    if not host or not username or (not password and not key_filename):
        print(
            "Error: faltan variables de entorno requeridas "
            "(VPS_HOST, VPS_USER y VPS_SSH_KEY o VPS_PASSWORD).",
            file=sys.stderr,
        )
        sys.exit(1)

    ssh = paramiko.SSHClient()
    ssh.load_system_host_keys()
    ssh.set_missing_host_key_policy(paramiko.RejectPolicy())

    try:
        print(f"Connecting to VPS {host}:{port} via SSH...")
        ssh.connect(
            hostname=host,
            port=port,
            username=username,
            password=password,
            key_filename=key_filename,
            timeout=25,
        )
        print("Connected successfully to VPS.")

        image_ref = f"ghcr.io/vonpeper/vendettamusic:{image_tag}"
        commands = [
            f"podman pull {image_ref}",
            "systemctl --user restart vendetta || sudo systemctl restart vendetta",
        ]
        for cmd in commands:
            print(f"Running: {cmd}")
            _, stdout, stderr = ssh.exec_command(cmd)
            out = stdout.read().decode("utf-8", errors="ignore")
            err = stderr.read().decode("utf-8", errors="ignore")
            if out:
                print(out)
            if err:
                print("STDERR:", err)

        print("VPS Redeployment finished successfully!")
    except Exception as e:
        print(f"Error during VPS redeploy: {e}", file=sys.stderr)
        sys.exit(1)
    finally:
        ssh.close()


if __name__ == "__main__":
    redeploy()
