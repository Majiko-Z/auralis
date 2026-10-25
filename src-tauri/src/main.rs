#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if auralis_lib::cleanup::try_run_from_args() {
        return;
    }
    auralis_lib::run();
}
