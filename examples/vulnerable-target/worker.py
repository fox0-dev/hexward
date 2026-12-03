import pickle
import subprocess


def run_archive_job(archive_name: str, serialized_state: bytes):
    state = pickle.loads(serialized_state)
    subprocess.run(f"tar -czf /tmp/{archive_name}.tar.gz /var/data", shell=True)
    return state
