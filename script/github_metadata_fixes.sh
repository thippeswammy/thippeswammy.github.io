#!/usr/bin/env bash
# GitHub metadata fixes for CV/SLAM repos that have no description or too few topics.
# Descriptions reuse wording already in data/portfolio.json (nothing invented).
# REVIEW, then run after `gh auth login`.  Usage: bash script/github_metadata_fixes.sh
set -uo pipefail  # keep going: archived repos are read-only and fail
U=thippeswammy

edit() { # repo, description, topics(comma)
  gh repo edit "$U/$1" --description "$2" $(echo "$3" | tr ',' '\n' | sed 's/^/--add-topic /' | tr '\n' ' ') || echo "skipped $1"
}

edit DPVO "Re-implementation of Deep Patch Visual Odometry, evaluated on KITTI and custom sequences." \
  "visual-odometry,deep-learning,computer-vision,kitti,slam,pytorch"
edit VO2MAP "Monocular visual odometry on KITTI and calibrated dashcam footage, aligned with road-map routes to place trajectories on a map." \
  "visual-odometry,monocular,camera-calibration,kitti,computer-vision,mapping"
# (RoadTagByCameraGps is archived: read-only, topics were applied before archive check; description skipped)
# edit RoadTagByCameraGps "Android app (Kotlin) that records GPS, device orientation and trajectory alongside the camera for road data collection." \
edit MultipleVo "Benchmark bench running several visual-odometry methods (stereo SOFT, monocular feature-based, dense optical flow) on the same data." \
  "visual-odometry,optical-flow,opencv,benchmark,computer-vision,python"
edit ros2_learning "ROS 2 practice workspace." "ros2,robotics"
# Forks used in the portfolio: topics make them discoverable and show intent.
gh repo edit "$U/ros2-depth-anything-v3-trt" --add-topic ros2 --add-topic tensorrt --add-topic monocular-depth --add-topic depth-estimation --add-topic point-cloud || echo skipped
gh repo edit "$U/kitti-odom-eval" --add-topic kitti --add-topic visual-odometry --add-topic evaluation || echo skipped
# SceneComposer (private, in portfolio): no description or topics on GitHub yet.
edit SceneComposer "Synthetic dataset generation for detection and instance segmentation: real object crops composed into new scenes, clean YOLO/COCO labels, provenance manifest." \
  "synthetic-data,dataset-generation,object-detection,instance-segmentation,yolo,coco,computer-vision,data-augmentation"
# Other repos without descriptions are intentionally left alone (not part of the portfolio).
